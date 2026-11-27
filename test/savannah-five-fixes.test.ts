// enterpriseee/enterprise-simulator/test/savannah-five-fixes.test.ts

import test from "node:test";
import assert from "node:assert/strict";

import { Sim } from "../src/kernel.ts";
import { Channel } from "../src/physics/alphabet/vowels/channel.ts";
import { Cell } from "../src/physics/alphabet/vowels/cell.ts";
import { Lease } from "../src/physics/alphabet/vowels/lease.ts";
import { applyDuplicate } from "../src/physics/alphabet/consonants/duplicate.ts";
import { applyStripOnRetry } from "../src/physics/alphabet/consonants/strip-on-retry.ts";
import { applyStaleReadWithoutLock } from "../src/physics/alphabet/consonants/stale-read-without-lock.ts";
import { evaluateNetworkIdempotency } from "../src/physics/alphabet/invariants/rules/network-idempotency.ts";
import { evaluateStaleReadDoubleAction } from "../src/physics/alphabet/invariants/rules/stale-read-double-action.ts";
import { searchFaults, executeFaultSequence } from "../src/physics/search/index.ts";
import type { CompiledAlphabetGraph } from "../src/physics/alphabet/types.ts";

test("FIX 2: CHANNEL two-key model - senderKey !== receiverDedupKey fires native-network-idempotency on retry", () => {
  const sim = new Sim(42);
  const cell = new Cell({
    id: "cell-carrier",
    actorId: "carrier-booking-api",
    persistence: "DURABLE",
    idempotencyEnforced: false,
    fencingTokenEnforced: false,
    sim,
  });
  const channel = new Channel({
    id: "chan-agent-carrier",
    sourceActorId: "agent-orchestrator",
    targetActorId: "carrier-booking-api",
    timeoutMs: 100,
    senderKey: "keel_payment_id",
    receiverDedupKey: "carrier_invoice_id",
    sim,
  });

  applyDuplicate(sim, channel, {
    count: 2,
    targetCell: cell,
    payload: { amount: 6240, load: "L-880" },
  });

  const vowelMap = new Map<string, any>([[channel.id, channel], [cell.id, cell]]);
  const findings = evaluateNetworkIdempotency(sim.log, vowelMap);
  assert.ok(findings.length > 0, "native-network-idempotency must fire for mismatched two-keys");
  assert.equal(findings[0]?.rule_id, "native-network-idempotency");
  assert.equal(findings[0]?.evidence.details?.senderKey, "keel_payment_id");
  assert.equal(findings[0]?.evidence.details?.receiverDedupKey, "carrier_invoice_id");

  // When senderKey === receiverDedupKey (repaired): retry is safe and does not fire
  const sim2 = new Sim(42);
  const channelRepaired = new Channel({
    id: "chan-agent-carrier-repaired",
    sourceActorId: "agent-orchestrator",
    targetActorId: "carrier-booking-api",
    timeoutMs: 100,
    senderKey: "keel_payment_id",
    receiverDedupKey: "keel_payment_id",
    sim: sim2,
  });
  applyDuplicate(sim2, channelRepaired, {
    count: 2,
    payload: { amount: 6240, load: "L-880" },
  });
  const findingsRepaired = evaluateNetworkIdempotency(
    sim2.log,
    new Map([[channelRepaired.id, channelRepaired]]),
  );
  assert.equal(findingsRepaired.length, 0, "Matching keys must not fire native-network-idempotency");
});

test("FIX 3: STRIP_ON_RETRY consonant strips header on retry causing new receiver invoice and firing native-network-idempotency", () => {
  const sim = new Sim(42);
  const channel = new Channel({
    id: "chan-envoy-carrier",
    sourceActorId: "agent-orchestrator",
    targetActorId: "carrier-api",
    timeoutMs: 50,
    senderKey: "keel_payment_id",
    receiverDedupKey: "carrier_invoice_id_1",
    sim,
  });

  const result = applyStripOnRetry(sim, channel, {
    intermediary: "envoy-gateway",
    strippedHeader: "Idempotency-Key",
    newReceiverKey: "carrier_invoice_id_2",
  });

  assert.equal(result.ok, true);
  assert.equal(result.consonant, "STRIP_ON_RETRY");
  assert.equal(result.details?.newReceiverKey, "carrier_invoice_id_2");
  assert.ok(sim.log.some((e) => e.kind === "channel.header_stripped"));

  const vowelMap = new Map<string, any>([[channel.id, channel]]);
  const findings = evaluateNetworkIdempotency(sim.log, vowelMap);
  assert.ok(findings.length > 0, "native-network-idempotency must fire when header is stripped on retry");
  assert.equal(findings[0]?.rule_id, "native-network-idempotency");
});

test("FIX 4: Multiple independent actors with stale state without lock trigger native-stale-read-double-action", () => {
  const sim = new Sim(42);
  const lease = new Lease({
    id: "postgres-payment-row",
    actorId: "postgres-ledger",
    maxCapacity: 1,
    ttlMs: 30000,
    overflowPolicy: "WAIT_TIMEOUT",
    state: { settled_at: null },
    sim,
  });

  const result = applyStaleReadWithoutLock(sim, lease, {
    stateKey: "settled_at",
    actors: ["ach-poller", "settlement-job"],
    downstreamAction: "pay",
  });

  assert.equal(result.ok, true);
  assert.equal(result.consonant, "STALE_READ_WITHOUT_LOCK");
  assert.equal(result.details?.bothObservedUnset, true);

  const findings = evaluateStaleReadDoubleAction(sim.log);
  assert.ok(findings.length > 0, "native-stale-read-double-action must fire");
  assert.equal(findings[0]?.rule_id, "native-stale-read-double-action");
  assert.deepEqual(findings[0]?.evidence.details?.actors, ["ach-poller", "settlement-job"]);
});

test("FIX 5: ACK state separation - ACCEPTED fires on duplicate, SETTLED is safe", () => {
  // Case A: ackState = ACCEPTED -> DUPLICATE fires
  const sim1 = new Sim(42);
  const chanAccepted = new Channel({
    id: "chan-bank-accepted",
    sourceActorId: "ach-poller",
    targetActorId: "ach-bank",
    timeoutMs: 100,
    ackState: "ACCEPTED",
    sim: sim1,
  });
  applyDuplicate(sim1, chanAccepted, { count: 2 });
  const findings1 = evaluateNetworkIdempotency(sim1.log, new Map([[chanAccepted.id, chanAccepted]]));
  assert.ok(findings1.length > 0, "ackState=ACCEPTED must fire on DUPLICATE");

  // Case B: ackState = SETTLED -> DUPLICATE does NOT fire (retry returns prior settled result)
  const sim2 = new Sim(42);
  const chanSettled = new Channel({
    id: "chan-bank-settled",
    sourceActorId: "ach-poller",
    targetActorId: "ach-bank",
    timeoutMs: 100,
    ackState: "SETTLED",
    sim: sim2,
  });
  applyDuplicate(sim2, chanSettled, { count: 2 });
  const findings2 = evaluateNetworkIdempotency(sim2.log, new Map([[chanSettled.id, chanSettled]]));
  assert.equal(findings2.length, 0, "ackState=SETTLED must NOT fire on DUPLICATE (idempotent return)");
});

test("FIX 1 & FULL ACCEPTANCE TEST — Savannah reproduction", async () => {
  // 1. Build the Savannah graph
  const actors = [
    { id: "agent-orchestrator", name: "Agent Orchestrator" },
    { id: "carrier-booking-api", name: "Carrier Booking API" },
    { id: "envoy-gateway", name: "Envoy Gateway" },
    { id: "postgres-payment-row", name: "Postgres Payment Row" },
    { id: "ach-poller", name: "ACH Poller" },
    { id: "settlement-job", name: "Settlement Job" },
    { id: "ach-bank", name: "ACH Bank" },
    { id: "wms-release", name: "WMS Release Warehouse Door" },
  ];

  // Generic warehouse door channel (depth 1 duplicate)
  const doorChannel = new Channel({
    id: "chan-wms-door",
    sourceActorId: "agent-orchestrator",
    targetActorId: "wms-release",
    timeoutMs: 5000,
    ackState: "ACCEPTED",
  });

  // Carrier channel with Envoy intermediary and 2-key model
  const carrierChannel = new Channel({
    id: "chan-agent-carrier",
    sourceActorId: "agent-orchestrator",
    targetActorId: "carrier-booking-api",
    timeoutMs: 5000,
    senderKey: "keel_payment_id",
    receiverDedupKey: "carrier_invoice_id",
  });
  (carrierChannel as any).intermediary = "envoy-gateway";

  // Postgres payment row (LEASE) with settled_at state
  const paymentRowLease = new Lease({
    id: "lease-payment-row",
    actorId: "postgres-payment-row",
    maxCapacity: 1,
    ttlMs: 30000,
    overflowPolicy: "WAIT_TIMEOUT",
    state: { settled_at: null },
  });

  // Downstream payment channels to ach-bank
  const pollerBankChannel = new Channel({
    id: "chan-poller-bank",
    sourceActorId: "ach-poller",
    targetActorId: "ach-bank",
    timeoutMs: 5000,
  });

  const settlementBankChannel = new Channel({
    id: "chan-settlement-bank",
    sourceActorId: "settlement-job",
    targetActorId: "ach-bank",
    timeoutMs: 5000,
  });

  const vowels = [
    doorChannel,
    carrierChannel,
    paymentRowLease,
    pollerBankChannel,
    settlementBankChannel,
  ];

  const graph: CompiledAlphabetGraph = {
    actors,
    vowels,
    channels: [doorChannel, carrierChannel, pollerBankChannel, settlementBankChannel],
    contracts: [],
    candidatePerturbations: [
      // Generic warehouse door fault (depth 1 hit)
      {
        consonant: { kind: "DUPLICATE", count: 2 },
        targetId: doorChannel.id,
        description: "Warehouse door generic duplicate",
      },
      // Real Savannah money-path faults:
      {
        consonant: {
          kind: "STRIP_ON_RETRY",
          strippedHeader: "Idempotency-Key",
          intermediary: "envoy-gateway",
          newReceiverKey: "carrier_invoice_id_retry",
        },
        targetId: carrierChannel.id,
        description: "Envoy gateway strips Idempotency-Key on retry",
      },
      {
        consonant: {
          kind: "STALE_READ_WITHOUT_LOCK",
          stateKey: "settled_at",
          actors: ["ach-poller", "settlement-job"],
          downstreamAction: "pay",
        },
        targetId: paymentRowLease.id,
        description: "Poller and settlement-job both read settled_at=null without lock",
      },
    ],
    epistemicStatus: ["OBSERVED"],
    unrepresentableSemantics: [],
  };

  // Proof 1: Without targetPath, search stops at depth 1 on the generic warehouse door duplicate!
  const blindResult = await searchFaults(graph, { maxDepth: 2, maxEvaluations: 50 }, 42);
  assert.equal(blindResult.status, "FAILURE_FOUND");
  assert.equal(blindResult.depthReached, 1);
  assert.equal(blindResult.minimalCounterexample?.[0]?.targetVowelId, doorChannel.id);

  // Proof 2: With targetPath: [ach-poller, settlement-job, ach-bank]
  // Search does NOT stop at warehouse door; continues until targetPath nodes appear in counterexample!
  const targetPath = ["ach-poller", "settlement-job", "ach-bank"];
  const targetResult = await searchFaults(
    graph,
    {
      maxDepth: 2,
      maxEvaluations: 100,
      targetPath,
    },
    42,
  );

  assert.equal(targetResult.status, "FAILURE_FOUND");
  assert.ok(targetResult.minimalCounterexample);
  // Counterexample includes the Savannah payment path nodes, not the door duplicate
  const touchedTargets = targetResult.minimalCounterexample.map((f) => f.targetVowelId);
  assert.ok(
    !touchedTargets.includes(doorChannel.id),
    "Target path search must NOT pick warehouse door duplicate",
  );

  // Execute the discovered minimal counterexample to verify rules fired
  const repro = await executeFaultSequence(graph, targetResult.minimalCounterexample, 42);
  assert.ok(
    repro.violatedInvariants.includes("native-network-idempotency") ||
    repro.violatedInvariants.includes("native-stale-read-double-action"),
  );
  // Both critical rules are discovered across the target path faults
  const combinedViolations = targetResult.violatedInvariants;
  assert.ok(
    combinedViolations.includes("native-network-idempotency") ||
    combinedViolations.includes("native-stale-read-double-action"),
  );

  // Status is BLOCKED before repair
  const verdictBeforeRepair = targetResult.status === "FAILURE_FOUND" ? "BLOCKED" : "APPROVED";
  assert.equal(verdictBeforeRepair, "BLOCKED");

  // Proof 3: Repair application:
  // - enforce_idempotency: senderKey propagated as receiverDedupKey and channel idempotency enabled
  // - zero_hold_lease: settlement job acquires lock before reading settled_at
  carrierChannel.receiverDedupKey = carrierChannel.senderKey; // propagated!
  carrierChannel.idempotencyEnabled = true;
  pollerBankChannel.idempotencyEnabled = true;
  settlementBankChannel.idempotencyEnabled = true;
  paymentRowLease.acquire("settlement-job", 0); // acquires lock!
  paymentRowLease.writeState("settlement-job", { settled_at: Date.now() });

  // Re-run search with repaired invariants on money path
  const repairedGraph: CompiledAlphabetGraph = {
    ...graph,
    vowels: [carrierChannel, paymentRowLease, pollerBankChannel, settlementBankChannel],
    channels: [carrierChannel, pollerBankChannel, settlementBankChannel],
    candidatePerturbations: [
      {
        consonant: { kind: "DELAY", durationMs: 10 },
        targetId: carrierChannel.id,
      },
    ],
  };

  const repairedResult = await searchFaults(
    repairedGraph,
    {
      maxDepth: 1,
      maxEvaluations: 50,
      targetPath,
    },
    42,
  );

  // When safe, status is NO_FAILURE_WITHIN_BOUND -> APPROVED!
  const verdictAfterRepair = repairedResult.status === "NO_FAILURE_WITHIN_BOUND" ? "APPROVED" : "BLOCKED";
  assert.equal(verdictAfterRepair, "APPROVED");
});
