<div align="center">
  <img src="logo.png" alt="DISTRIB Logo" width="120" style="border-radius: 12px; margin-bottom: 12px;" />
  <h1>DISTRIB</h1>
  <p><strong>Catch duplicate charges, lost updates, and cascading workflow failures before you ship.</strong></p>
</div>

---

Production outages rarely come from a single bug—they come from a dropped response triggering a retry, a lock expiring mid-operation, or a downstream queue saturating under load.

**DISTRIB** models your distributed workflows on a deterministic virtual-time engine, injects real-world faults (dropped ACKs, delays, partitions, lock expirations, pool saturation, volatile wipes), shrinks failing traces to the minimal steps that break it, and returns an **`APPROVED`** or **`BLOCKED`** verdict with a reproducible seed.

- **Minimal Failure Repro:** Shrinks complex failures into the exact 1–3 steps needed to reproduce them.
- **Verified Architecture Patches:** Re-tests fixes (idempotency keys, fencing tokens, load shedding) against the exact same faults before engineers write code.
- **Latency Cliff Measurement:** Finds the millisecond threshold where timeouts and retries collapse throughput.
- **100% Local & Air-Gapped:** Runs on Node.js (`>= 22.18`) with **zero runtime third-party dependencies**—no cloud services, no external DBs, no required APIs.

---

### Example Output

```text
Verdict:  BLOCKED (seed: 48291)
Failure:  Duplicate charge on timeout + retry
Repro:    1. SEVER_POST_COMMIT(payment-api -> ledger)
          2. DUPLICATE(client -> payment-api)
Patch:    enforce_idempotency -> APPROVED (0 findings)
```

---

## Quickstart

```bash
git clone https://github.com/sahiln27042008-blip/distrib.git
cd distrib
npm ci
npm run typecheck    # tsc --noEmit (0 errors)
npm test             # full test suite (node --test "test/**/*.test.ts")
npm run demo         # CLI refund preset demo -> out/
npm run serve        # starts local UI & MCP server on 127.0.0.1:8787
```

### Optional Local LLM Configuration (`.env` or `.env.local`)

```env
META_BASE_URL="http://localhost:11434/v1"
META_MODEL="llama3.3"
META_API_KEY="ollama"
```

If no `META_BASE_URL` / `META_API_KEY` is configured, DISTRIB runs offline with the deterministic `MockOrchestrator`.

---

## Core Capabilities

1. **Deterministic Virtual-Time Fault Injection (`src/kernel.ts`)**: Models virtual clocks (`Sim.now`) and seeded PRNG (`mulberry32`). Every finding reproduces identically from its integer `seed`.
2. **Automated Fault Search (`audit_workflow_reliability`)**: Runs bounded Iterative Deepening search across `CELL`/`REGISTER`, `LOG`, `LEASE`, and `CHANNEL` primitives to uncover depth-1 and multi-step failures.
3. **Trace Shrinking (`ddmin`)**: Automatically reduces multi-step failure schedules down to the exact minimal steps required to trigger the bug.
4. **Patch Verification & Cliff Sweeps**: Tests architectural mitigations (`verify_architecture_patch`) and binary-searches latency collapse thresholds (`sweep_latency_cliff`).
5. **Local MCP Tooling (`src/mcp/server.ts`)**: Exposes 16 MCP tools over loopback HTTP (`127.0.0.1:8787`) for AI-assisted workflow auditing and deterministic SVG timeline replay.

---

## Technical Reference (Engineering)

![DISTRIB System Architecture](architecture-schematic.png)

### Requirements
- **Node.js `>= 22.18`** (uses native TypeScript execution and built-in `node:sqlite`; Node 18 / 20 are not supported)
- **Zero runtime third-party dependencies** (`typescript` and `@types/node` are devDependencies for typechecking)

### Primary MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `create_workflow` / `insert_node` | Build or update a distributed topology graph (`CELL`/`REGISTER`, `LOG`, `LEASE`, `CHANNEL`). |
| `audit_workflow_reliability` | Run bounded IDDFS fault search + native invariants + `ddmin` shrinking. Returns `APPROVED` / `BLOCKED`, `seed`, `minimalSteps`, and `findings`. |
| `replayFaultScenario` | Replay any finding deterministically by `seed`, shrink the trace, and generate a monochrome `timelineSvg`. |
| `verify_architecture_patch` | Test architectural fixes (`enforce_idempotency`, `zero_hold_lease`, `fencing_token_enabled`, `shed_at_threshold`) across fault permutations. |
| `sweep_latency_cliff` | Binary-search exact timeout and latency collapse boundaries. |

### Repository Layout

```text
src/
  kernel.ts                                  virtual clock, mulberry32 PRNG, scheduler, bounded log
  physics/
    alphabet/
      vowels/                                CELL, LOG, LEASE, CHANNEL primitives
      consonants/                            DELAY, SEVER, DUPLICATE, SATURATE, WIPE, CORRUPT
      invariants/
        native-auditor.ts                    7 native invariant rules
    search/
      fault-search.ts                        bounded IDDFS fault explorer
      execute-faults.ts                      virtual-time execution & finding aggregation
      trace-shrinker.ts                      Zeller ddmin trace shrinker
      cliff-finder.ts                        latency/capacity cliff binary search
  mcp/
    server.ts                                loopback-only HTTP MCP server (16 tools)
    tools/
      causal-audit.ts                        audit_workflow_reliability
      replay-fault-scenario.ts               replayFaultScenario + monochrome SVG generator
      causal-verify.ts                       verify_architecture_patch
      causal-cliff.ts                        sweep_latency_cliff
test/                                        node:test suites
```

---

## Safety & Verification Boundary

**DISTRIB is an architectural model checker and deterministic simulation testbed, not an autonomous production deployment authority.**

- All counterexample traces, invariant findings, latency cliffs, and synthesized patches are formal model outputs and **must be reviewed, verified, and tested by human engineers** before any production deployment.
- Simulation operates on modeled topologies and virtual clocks; it complements—and does not replace—staging load tests, integration tests, and live observability.
