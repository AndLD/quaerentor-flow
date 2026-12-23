[← Phase 24 — Review before publishing](./README.md)

# Phase 24 — Review before publishing — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-21 — the phase is planned
- **Branch:** `docs/plan-release-0.2.4`
- **Decisions / deviations from the plan:** asked by the owner for the new `0.2.4`: a switch for automatic publishing or for a manual review, whichever suits the flow. Chosen by the orchestrator of flow 6: "Review before publishing", off by default, written as the specification says; the owner reviews the choices at the acceptance (16.9). A phase of its own: the phases that built a bot's runs and publishing (11, 12) are done, and phase 21 is the first result.
- **Next step:** 24.1 in flow 6, step 4h.

### 2026-12-22 — the phase is closed
- **Done:** 24.1, 24.2 and 24.3 are merged (#544, #546, #548), released in `0.2.4` (#550) and deployed.
- **Exit criteria:** they hold by the tests of the suite that each task's log names: a post held, waiting and told about, edited and published once, the run recording who and whether it was edited, an untouched post expiring after 24 hours, and a bot with the switch off publishing as before.
- **Not verified:** on a server with a real post and the real Telegram; the owner's acceptance (16.9) holds it. 24.2 and 24.3 had no separate security review (24.1's changed four things).
- **Deferred:** a rich-text editor in place of the per-line HTML, only if users find the lines hard; the review by an editor of a shared bot, with the sharing of bots.
- **Next step:** none in the phase.

### 2026-12-23 — reopened for 24.4, and closed again
- **Done:** 24.4 is merged (#591): a bot's user sets how long a post waits, or no end, and whether it is published or dropped then and its items freed. It ships in `0.2.5`.
- **Exit criteria:** the new one holds by the tests that 24.4's log names (the sweep and the store, the API, the cabinet's form, and `post-review` end to end at 360 px and on the desktop, in both languages); the earlier ones hold as before, with today's behaviour as the default.
- **Not verified:** on a server with a real post; the owner's acceptance (16.9) holds it.
- **Next step:** none in the phase.
