[← Phase 11 — Bots on the service](./README.md)

# Phase 11 — Bots on the service — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-12 — the phase is done
- **Branch:** `docs/phase-11-done`
- **Exit criteria:** met by 11.1–11.12 as merged. A bot created through the API with the owner's configuration runs on its schedule and on request and publishes through its own token with 0.1.0's layout and checks (11.1, 11.3–11.6, the runner's end-to-end spec); a failed stage is retried and the run names it (11.3); a sixth run in 24 hours is refused (11.3); the token is stored encrypted and never returned (11.2); the data of 0.1.0 moves into the owner's bot by a script that a second run leaves unchanged (11.8).
- **Deferred:** the outlets that runs find and the discovery of their feeds (0.1.0's 8.5 and 8.8, moved from 11.4 to 11.11) are issue I-43, for a later version; the phase does not wait for them. Defect I-42 (a retried writing stage sends the data requests again) is open in the queue.
- **Decisions that wait for the owner:** none beyond those of flow 2's step reports.
- **Next step:** the next step of flow 2.
