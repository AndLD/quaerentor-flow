[← Phase 9 — Service design](./README.md)

# Phase 9 — Service design — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-12 — the tasks are re-rated by the owner
- **Branch:** `docs/rerate-phase-9`
- **Decisions / deviations from the plan:** the owner re-rated the phase (2026-12-12): with Q9–Q35 and T1–T16 answered, its tasks write recorded decisions down rather than research them, so the phase goes from 28 to 16 SP. 9.1 C3 8→5 SP (the whole specification, kept consistent across the product); 9.2 C3 5→3 (the bounded contexts are still a synthesis); 9.3 C3→C2 3→1 (PostgreSQL on Neon with Prisma, T5–T6; the move of the data of 0.1.0 is left); 9.4 C3→C2 2→1 (BullMQ behind `JobQueue`, T7); 9.5 C3→C2 3→2 (one pool, own pages, SES, Google, T10 and T12; the roles of Q20); 9.6 C3 3→2 (stays C3: T17, the capacity of Oracle's region, is open); 9.7 C3→C2 2→1 (T11, T15); 9.8 C3→C2 2→1 (T13). Q23 stays open in the specification until `0.2.0-dev.5`
- **Next step:** step 1 of flow 2, when the owner runs it; T17 is answered before 9.6 or recorded there as an open risk.

### 2026-12-12 — the phase is closed
- **Branch:** `docs/flow-2-step-1-done`
- **Delivered:** the specification of the service (9.1, #207) and design records 0002 to 0008 (9.2–9.8, #208–#214), accepted by the owner, who had them merged on 2026-12-12 after answering T17 and choosing Redis over Valkey; the records' status set to `accepted`
- **Exit criteria:** records 0002–0008 accepted ✅; T1–T17 answered and deleted from the register ✅; the stack file names the tools chosen ✅; no open question of `0.2.0` left in the product register ❌: Q17, Q18, Q22, Q23 and Q27 stay open
- **Decisions / deviations from the plan:** the five questions are carried to the website (phase 14), whose tasks cite them and whose step of flow 2 stops for the owner's texts; Q27 (the name) is also needed by 10.10, which builds the name as one constant until it is answered (flow 2's log, the decision of this date)
- **Next step:** phase 10, step 2 of flow 2
