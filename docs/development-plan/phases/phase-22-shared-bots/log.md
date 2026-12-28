[← Phase 22 — Shared bots](./README.md)

# Phase 22 — Shared bots — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-19 — the phase is planned
- **Branch:** `docs/phase-22-shared-bots`
- **Decisions / deviations from the plan:** asked by the owner for `0.3.0`: a bot shared to see it or to edit it. Accepted by them with the proposal: channels, tokens and keys stay with the owner; every plan can share, with 1 person on Free, 3 on Plus and 10 on Pro for a bot; a failure is told to the owner, and to an editor who asks for it; another owner, teams and public links are left for later. Read in the code the same day: every read of a bot asks for its user, so the access is one rule in one place; a save of an older version is refused already; and the key in a header of a data request is found by the request's name and not by its address, which is safe with one user and not with an editor (22.2).
- **Next step:** 22.1 in flow 3, step 4b.

### 2026-12-27 — the phase moves to `0.2.11`
- **Branch:** `docs/shared-bots-0.2.11`
- **Decisions / deviations from the plan:** by the owner, from `0.3.0` to `0.2.11` of flow 6, before the payments. The number of guests is a limit of the plans of 13.14, and the choice of who keeps the access on a smaller plan goes to 17.9. The release waits for the emails of 16.7; the building does not.
- **Next step:** 22.1 and 22.2 in flow 6, step 10h, at the owner's word.

### 2026-12-27 — 22.2 comes after 22.1
- **Branch:** `docs/flow-6-row-of-22.2`
- **Decisions / deviations from the plan:** 22.2 needs the editor and the rule of access of 22.1, so it no longer runs beside it; 22.3 needs I-228 and 22.5 needs I-227, as their issues say.
- **Next step:** 22.1 in flow 6, step 10h, at the owner's word.

### 2026-12-28 — the phase is done
- **Branch:** `feature/22.6-bot-handover` (the last task), pull request #811.
- **Decisions / deviations from the plan:** a handover is an invitation whose access is the bot itself (no table of its own), and a bot that is handed over is paused with the reason `handover`, leaves the bots library and loses its draft, which the product text names. The refusal "while a take-down or a clearing works" is not made (nothing says one works); the texts say "a run or a resend". Each exit criterion with the test that shows it is in [the log of 22.6](./22.6.log.md#the-exit-criteria-of-phase-22-by-the-test-that-shows-each); the one that no test shows end to end is a handed bot run to a channel with the new owner's token.
- **Next step:** none; `0.2.11` is cut by step 10i of flow 6.
