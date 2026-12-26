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

### 2026-12-25 — the phase is closed (25.9, flow 6, row 29)
- **Done:** 25.1 to 25.10 are merged (#671 to #695 in the logs of the tasks), for `0.2.8`; its cut waits for the owner's word.
- **Exit criteria**, one by one, by the tests the logs of the tasks name: a user sets tags, a description, an image and a cover and publishes (25.2: units and API tests; **no end-to-end spec drives the cabinet's form**, the specs publish by the API); a visitor finds it by a word and a tag and reads its settings and posts (25.3, 25.4: API and `bots-library.spec.ts`), and nothing private is in any open answer (25.1's unit test of the view, and now `bots-library-open-routes` over every open route, a copy included); the author is named unless anonymous, when only admins see who (25.1, and the anonymous test of 25.9); another user likes and copies it (25.5, 25.6: API tests and the end-to-end copy), and the copy runs after they give a key and a channel (checked as far as the copy being a paused bot with no key or channel and a guide to give them; **a run of a copy was not made**); an admin sees both counts, promotes, puts it on the landing page, blocks it and it leaves all three at once (25.7, 25.8: `admin-library-bots.spec.ts` and `bots-library.spec.ts`); a user without the right cannot publish (25.7); where the review is on, a bot is public only after approval (25.10).
- **Not verified:** the pass `phone-width.spec.ts` at 375 px ran here for the visitor's pages and the admin's only (it covers the library's list, a public bot's page, the docs and the legal pages; **not** the landing page with real bots, since the library is hidden there, and not the cabinet's page "Bots library" with a bot that waits); nothing on a real server with real users, real files or a real mailbox; the legal texts by a lawyer or by the owner; the owner's acceptance (16.9). The failure of `admin-library.spec.ts` on the phone in uk, seen once in 25.8, was not met again here, since that spec was not run.
- **Deferred:** a limit of requests for the open routes and the profile route; holding back each change of an approved bot; deleting a profile's pictures when a bot is taken out.
- **Decision for the owner:** every user is asked to accept the new terms and privacy policy at their next visit ([25.9's log](./25.9.log.md)).
- **Next step:** none in the phase; flow 6 goes on to the cut of `0.2.8` (10c).
