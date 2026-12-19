[← Phase 22 — Shared bots](./README.md)

# Phase 22 — Shared bots — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-19 — the phase is planned
- **Branch:** `docs/phase-22-shared-bots`
- **Decisions / deviations from the plan:** asked by the owner for `0.3.0`: a bot shared to see it or to edit it. Accepted by them with the proposal: channels, tokens and keys stay with the owner; every plan can share, with 1 person on Free, 3 on Plus and 10 on Pro for a bot; a failure is told to the owner, and to an editor who asks for it; another owner, teams and public links are left for later. Read in the code the same day: every read of a bot asks for its user, so the access is one rule in one place; a save of an older version is refused already; and the key in a header of a data request is found by the request's name and not by its address, which is safe with one user and not with an editor (22.2).
- **Next step:** 22.1 in flow 3, step 4b.
