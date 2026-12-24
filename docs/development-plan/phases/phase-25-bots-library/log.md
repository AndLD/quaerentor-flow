[← Phase 25 — The bots library](./README.md)

# Phase 25 — The bots library — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-24 — the phase is planned
- **Branch:** `docs/plan-0.2.8-extension`
- **Decisions / deviations from the plan:** asked by the owner for `0.2.8`. What the request left open, chosen by the orchestrator of flow 6, and the owner may change any of it: everyone sees the library, without an account too, while a like and a copy need one; the owner of a public bot is not named; a bot is public at once and an admin blocks it afterwards, with no review before; the last runs are the published posts alone, without the channel; a copy starts paused, with no key and no channel.
- **Next step:** 25.1 in flow 6, step 10b, which the other tasks need.

### 2026-12-24 — the owner's answers on the plan
- **Branch:** `docs/plan-0.2.8-owner-answers`
- **Decisions / deviations from the plan:** by the owner: the author of a public bot is named by default, with a choice to publish anonymously, and the admins with the right always see the owner (it was: never named); links to the library on the landing page and as an icon in the headers of the cabinet and of the admin area; a review by the admins before a bot is public, off by default, switched in the admin area (25.10, new); a copy starts paused, as planned; the phase stays in `0.2.8`. By the orchestrator: the switch of the review stands on the admin page of the library; a change of an approved bot shows at once, marked for the admins.
- **Next step:** 25.1 in flow 6, step 10b.

### 2026-12-24 — the review by plan and by tags
- **Branch:** `docs/plan-25.10-review-rules`
- **Decisions / deviations from the plan:** by the owner: the review of 25.10 has a value for unpaid users, one for paid users, and rules for users with a set of tags, which stand above the two. By the orchestrator: a rule fits a user who has all the tags of its set; of several that fit, the first in the admin's order holds; paid is any plan but the free one. 25.10 is 5 SP and needs the tags of users (13.20).
- **Next step:** 25.1 in flow 6, step 10b.
