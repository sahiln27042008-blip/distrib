<div align="center">
  <img src="logo.png" alt="DISTRIB Logo" width="120" style="border-radius: 12px; margin-bottom: 12px;" />
  <h1>DISTRIB</h1>
  <p><strong>Prove, before you ship, that your AI agents and distributed workflows won't cause duplicate charges, lost updates, or cascading outages.</strong></p>
</div>

---

DISTRIB models distributed architectures and multi-step AI agent workflows on a deterministic virtual-time kernel, exhaustively injects physical faults (dropped ACKs, delays, partitions, lock expirations, pool saturation, volatile wipes), shrinks failing traces to minimal counterexamples, and returns a formal **`APPROVED`** or **`BLOCKED`** verdict with reproducible seeds and monochrome timeline SVGs.

Everything runs **100% locally** on Node.js (`>= 22.18`) with **zero runtime third-party dependencies**—no cloud services, no external databases, and no paid APIs required.

---

## System Architecture & Verdict Authority

![DISTRIB System Architecture](architecture-schematic.png)

> **The Causal Alphabet Engine is the SOLE Verdict Authority. The Matrix track is a calibration & regression testbed only.**

| Layer | Role | Verdict Authority | Output |
| :--- | :--- | :---: | :--- |
| **Causal Alphabet Engine**<br/>(`audit_workflow_reliability`, `verify_architecture_patch`, `sweep_latency_cliff`) | Compiles topologies into formal substrates (`CELL`, `LOG`, `LEASE`, `CHANNEL`), runs bounded IDDFS or coverage-guided state-hash exploration (`mode: "guided"`), Swarm Testing (`useSwarm`), `sim.buggify()`, and protocol-aware triggers. | **SOLE AUTHORITY** | **`APPROVED`** or **`BLOCKED`** with shrunk `minimalSteps`, deterministic `seed`, and cryptographic fingerprint. |
| **Causal History Verifier (Elle-style)**<br/>(`src/physics/alphabet/invariants/causal-history-checker.ts`) | Automatically analyzes `sim.log` for `LOST_UPDATE`, `DIRTY_READ`, `SPLIT_BRAIN`, `STALE_LEASE_COMMIT`, `CAUSAL_VIOLATION`, `READ_SKEW`, `ABORTED_READ`, and `NON_MONOTONIC_READ` (with `[invokeTick, completeTick]` intervals). | **Feeds Engine** | Structured `Finding` records merged with native invariants. |
| **Quiescence & Convergence Phase**<br/>(`src/physics/alphabet/invariants/quiescence-checker.ts`) | Fault-free calm-down phase checking liveness (`quiescence-deadlock`) and replica hash convergence (`quiescence-divergence`). | **Feeds Engine** | Liveness & convergence `Finding` records. |
| **Delta Debugging Shrinker (`ddmin`)**<br/>(`src/physics/search/trace-shrinker.ts`) | Repeatedly partitions failing fault schedules in `O(log n)` runs while preserving relative virtual-time order. | **Minimizes Counterexamples** | `minimalSteps`, `shrinkRatio`. |
| **Replay & Timeline SVG**<br/>(`replayFaultScenario` MCP tool) | Deterministically replays any failure by `seed` and renders a monochrome `#000`/`#FFF`/`#888`/`#C00` SVG timeline. | **Repro & Visual Receipt** | `reproduced`, `timeline`, `timelineSvg`, `oneLineRepro`. |
| **Matrix Track (v1)**<br/>(`src/gate/reliability-gate.ts`) | Calibration and regression testbed across 6 empirical dials. | **NO VERDICT AUTHORITY** | `COVERAGE_REPORT` |

---

## Key Capabilities

1. **Pure Deterministic Virtual Time & Seeded PRNG (`src/kernel.ts`)**: Virtual clock (`Sim.now`), `mulberry32` PRNG (`Rng`), and `sim.buggify()` boundary hooks. Zero `Date.now()`, `setTimeout()`, or `Math.random()` inside `src/physics/`. Every finding reproduces identically from its integer `seed`.
2. **State-Hash Guided Exploration & Swarm Testing (`src/physics/search/guided-explorer.ts`, `swarm-profile.ts`)**: Explores up to depth 15 via canonical world-state hash corpus (`StateCorpus`), per-seed randomized Swarm fault profiles, and protocol-aware transition triggers (`ON_POST_COMMIT_PRE_ACK`, `ON_LEASE_EXPIRE_TRANSITION`, `ON_QUEUE_HIGH_WATER`).
3. **Automated History & Quiescence Oracles**: `auditCausalHistory(sim.log)` detects 8 concurrency/isolation anomalies (including `NON_MONOTONIC_READ` and `[invokeTick, completeTick]` overlaps), while `runQuiescencePhase` catches deadlocks, livelocks, and divergent replicas.
4. **Trace Shrinking (`ddmin`)**: Automatically reduces multi-step failure schedules down to the exact 1-minimal steps required to trigger the bug.
5. **AI-Native MCP Tooling (`src/mcp/server.ts`)**: Exposes 16 MCP tools over loopback HTTP (`audit_workflow_reliability`, `verify_architecture_patch`, `sweep_latency_cliff`, `replayFaultScenario`, `create_workflow`, `insert_node`, and more).
6. **100% Private & Air-Gapped Ready**: Connect to local **Ollama**, **vLLM**, or **LM Studio** via OpenAI-compatible env vars, or omit them to run offline with the seeded `MockOrchestrator`.

---

## Requirements

- **Node.js `>= 22.18`** (uses native TypeScript execution and built-in `node:sqlite`; Node 18 / 20 are not supported)
- **Zero runtime third-party dependencies** (`typescript` and `@types/node` are devDependencies for typechecking)

---

## Quickstart & Verification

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
# Ollama
META_BASE_URL="http://localhost:11434/v1"
META_MODEL="llama3.3"
META_API_KEY="ollama"
```

If no `META_BASE_URL` / `META_API_KEY` is configured, DISTRIB automatically runs with the deterministic offline `MockOrchestrator`.

---

## MCP Tools (AI Consumption)

Start the local MCP server (`npm run serve`) or import tools directly from `src/mcp/server.ts`:

| Tool | Purpose |
| :--- | :--- |
| `create_workflow` / `insert_node` | Build or update a distributed topology graph with substrates (`CELL`/`REGISTER`, `LOG`, `LEASE`, `CHANNEL`). |
| `audit_workflow_reliability` | Run bounded IDDFS fault search + `auditNative` + `auditCausalHistory` + `ddmin` shrinking. Returns `APPROVED` / `BLOCKED`, `seed`, `minimalSteps`, and `findings`. |
| `replayFaultScenario` | Replay any finding deterministically by `seed`, shrink the trace, and generate a monochrome `timelineSvg` (`viewBox="0 0 800 300"`). |
| `verify_architecture_patch` | Test architectural fixes (e.g., `enforce_idempotency`, `zero_hold_lease`, `fencing_token_enabled`, `shed_at_threshold`) across fault permutations. |
| `sweep_latency_cliff` | Binary-search exact timeout and latency collapse boundaries. |

---

## Repository Layout

```text
src/
  kernel.ts                                  virtual clock, mulberry32 PRNG, scheduler, bounded log
  physics/
    alphabet/
      vowels/                                CELL, LOG, LEASE, CHANNEL primitives
      consonants/                            DELAY, SEVER, DUPLICATE, SATURATE, WIPE, CORRUPT, ...
      invariants/
        native-auditor.ts                    7 native invariant rules
        causal-history-checker.ts            Elle-style 8-rule automated anomaly detector
        quiescence-checker.ts                calm-down liveness & convergence oracle
      triggers/
        protocol-triggers.ts                 state-transition fault hooks (VOPR-style)
    search/
      fault-search.ts                        bounded IDDFS + guided dispatcher
      guided-explorer.ts                     state-hash coverage-guided DST explorer
      state-corpus.ts                        canonical world-state hash corpus
      swarm-profile.ts                       per-seed randomized Swarm Testing profiles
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
