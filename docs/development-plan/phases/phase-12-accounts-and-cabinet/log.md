[← Phase 12 — Accounts and the cabinet](./README.md)

# Phase 12 — Accounts and the cabinet — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-09 — the phase is planned
- **Branch:** `docs/plan-releases-0.2.0-0.4.0`
- **Decisions / deviations from the plan:** planned from [the owner's draft of releases 0.2.0 to 0.4.0](../../../product/archived/draft-release-0.2.0-0.4.0.txt). The tasks are a first cut: the owner's answers to the [product questions](../../../product/open-questions.md) and the [engineering questions](../../cross-cutting/open-questions.md) may add, split or drop tasks before the phase starts.
- **Next step:** the owner answers the open questions; then the phase starts in its flow.

### 2026-12-17 — the phase is done
- **Branch:** `docs/phase-12-done`
- **Exit criteria:** met by 12.1–12.19 as merged, each checked against its test: sign-up, confirmation, sign-in, the reset of a password and the changes of a profile in both languages on desktop and at 360 px (`accounts.spec.ts`, `settings.spec.ts`, against the stub of Cognito), and once by the owner against the real pool on 2026-12-15, the sign-up to the reset ([12.2's log](./12.2.log.md)); the onboarding to a bot ready to run (`onboarding.spec.ts`); a run's breakdown, its post and the take-down (`bot-runs.spec.ts`); a second bot (`bots.spec.ts`) and a sixth run in 24 hours (`apps/api/test/integration/runs.test.ts`) refused with the limit named. CI green on `develop` at `15f6afb`.
- **Not done, deferred:** the email that approves a waiting account (12.16) waits for the service's emails (15.5) and is only logged; no notice to a user whose limit was raised (phase 14); avatars were tried against stubs only, the bucket being phase 16's; no real Telegram bot of a user and no real key of a user was tried; Google's sign-in is off until the owner makes its client.
- **For the owner:** the user pool of `development`, applied on 2026-12-15, needs the next apply of `deploy/terraform/identity` for 12.17 (the authenticator app) and 12.18 (the refresh token of 62 days).
- **Next step:** the cut of `0.2.0-dev.3` (step 9 of flow 2).

### 2026-12-17 — a correction of the entry above: what the user pool still needs
- **Branch:** `docs/phase-12-pool-correction`
- **For the owner:** the changes of 12.17 and 12.18 are **not** waiting: they were applied to the pool of `development` on 2026-12-16 ([the guide](../../../operations/identity.md)). What waits is the pre-sign-up function's code as [I-45](../../issues/archived/I-45.md) and I-46 changed it after that apply: the next apply of `deploy/terraform/identity` says `0 to add, 1 to change, 0 to destroy` without the Google variables (step 7 of the guide).
