[← Phase 18 — Support and incidents](./README.md)

# Phase 18 — Support and incidents — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-28 — 18.8 is added
- **Branch:** `docs/phase-27-readers-of-a-bot`
- **Decisions / deviations from the plan:** by the owner: people write to one address of support, not to one admin, "Report this bot" too. Their own address stands until a mailbox of the service's domain is made; Cloudflare's Email Routing can forward one, read in its documentation the same day.
- **Next step:** 18.1 in flow 3, step 5.

### 2027-01-02 — the phase is done
- **Branch:** the last of the nine tasks, 18.6 (#969), is merged as ccdc4694; 18.1 #957, 18.2 #962, 18.3 #963, 18.4 #968, 18.5 #967, 18.7 #961, 18.8 #958, 18.9 #965. All are in `0.3.1`, on production since 15:41 of that day.
- **The exit criteria, each by what shows it:** a user sends a report with its context and sees its status change (the end-to-end specs `support-reports` and `admin-support`, the integration test `support-admin`); a failure that repeats is one incident with the severity of the rules, for an endpoint, a run and a job (the integration tests `incident-store` and `incident-dead-letters`, the unit tests `incident-rules` and `incident-runs`); an incident above the threshold reaches the admin chat once (`support-alarms`, `incident-store`); the admins handle both kinds on one board (18.4).
- **What no test shows, open after the release:** a real error in Sentry and the link of an incident to it, a real email of the support, a message of the alarm chat, and the French, German, Polish and Russian words, read by no person.
- **Decisions / deviations from the plan:** the admin who handles a report is not kept, and an admin's answer has no pictures; both wait for a second admin or for a need.
- **Next step:** none.
