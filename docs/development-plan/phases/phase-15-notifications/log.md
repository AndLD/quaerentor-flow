[← Phase 15 — Notifications](./README.md)

# Phase 15 — Notifications — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-21 — the phase is closed
- **Done:** 15.1 to 15.7 are merged (the last, 15.6, in #463). Closed before the release branch of `0.2.2`, so that the release holds the close.
- **Exit criteria:** all hold, by the tests of the suite: a failed run shows in its user's cabinet with a toast and no reload (`apps/web/e2e/notifications.spec.ts`) and reaches that user alone (`apps/api/test/integration/notifications.test.ts`); an admins' event reaches the admins with its permission (`packages/modules/test/unit/notifications.test.ts`); a page tells what it missed since a time, and the list keeps read and unread (the integration tests of the API and of the store).
- **Not verified:** on a server. The emails are only logged until the service has its sender (16.7).
- **Deferred:** what 15.5 left went to 13.16, 16.7 and [I-117](../../issues/archived/I-117.md); the fan-out of a notice stays inside one request ([15.6's log](./15.6.log.md)).
- **Next step:** none in the phase.
