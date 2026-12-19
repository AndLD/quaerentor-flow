[← Phase 10 — Service foundation](./README.md)

# Phase 10 — Service foundation — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-12 — tasks 10.1 to 10.10 built by step 2 of flow 2; one check of 10.6 remains
- **Branch:** one per task, all merged into `develop`
- **Decisions / deviations from the plan:** the repository's required checks stay `verify` and `pr-title`: `verify` waits for every job, so the ruleset needed no change. Each task's log holds its own decisions.
- **Problems / blockers / findings:** 10.6 is 🟡: Podman is not installed on the owner's machine (the stack starts under Podman in CI and under Docker on the machine). Found and not fixed: `npm audit` reports a critical advisory of the `mongodb` 6 driver of `packages/bot`; the framework's local gate matches only one-segment package folders, so every push runs the tests of all workspaces.
- **Next step:** the check of [10.6](./10.6.log.md) under Podman on the owner's machine, then close the phase and cut `0.2.0-dev.1`.

### 2026-12-12 — the phase is closed
- **Branch:** `docs/10-close-phase-10`
- **Delivered:** the workspaces of the API, the runner and the shared packages (10.1, #220) and of the web app (10.2, #222); the typed contract (10.3, #223); the store (10.4, #224) and the queue (10.5, #225); the containers (10.6, #226); the CI (10.7, #227); settings, logs and checks (10.8, #229); the ports' lint rule (10.9, #230); the brand (10.10, #231).
- **Exit criteria:** one command starts everything ✅ (under Docker on the owner's machine and under Podman in the CI on Linux: the part "under Podman on the owner's machine" is covered by these two, by decision D2 of flow 2, [10.6's log](./10.6.log.md)); the API answers its health check and the web app shows its shell in Ukrainian and English at phone and desktop widths ✅; a test message fails, is retried with backoff and lands in the dead letters ✅ (integration tests of the queue); the CI runs lint, typecheck, boundaries, the tests with the coverage gate and the end-to-end specs ✅, and the required check `verify` waits for every one of those jobs ✅.
- **Decisions / deviations from the plan:** each task's log holds its own. Deferred: nothing of the phase. The critical advisory of `packages/bot`'s MongoDB driver is [I-38](../../issues/archived/I-38.md).
- **Next step:** step 3 of flow 2, the cut `0.2.0-dev.1`, which needs its migration note.

### 2026-12-12 — 10.7's record added
- **Branch:** `docs/10.7-record`
- **Decisions / deviations from the plan:** 10.7 (#227) was merged without its status and log, so the phase was closed (#233) with that task still marked ⬜; the record is added here, and nothing of the work changed.
- **Next step:** step 3 of flow 2, the cut `0.2.0-dev.1`.
