# Development plan

The plan of Quaerentor Flow: phases of tasks, each task one pull request. The method is the [plan method](../../harness/core/plan/README.md).
The phases of the first version (1–8) build from the bottom up: the quality gates first, then the domain and the store, then the news search, the post and its publishing,
the retention and the admin bot, and the deployment last, so that every phase ships green and each one uses only what the phases before it
delivered. The phases of the service for many users (9–22, releases `0.2.0` to `0.4.2`) start from its design with the owner (phase 9), then
its skeleton, the bots on the service, the accounts and the cabinet, the admin area, the website and the notifications, and its hosting; then
shared bots (`0.2.11`), the readers of a bot (`0.2.12`), the bots of the landing page by language (`0.2.13`), a test post to the readers too (`0.2.14`), one way of reading from outside (`0.2.15`), Bing News and the sources that bots start with (`0.2.16`), a bot's channel on its public page, the switches of the alarm chat and a search in the header (`0.2.17`), payments (`0.3.0`), support (`0.3.1`), the opening to everyone (`0.3.2`), Telegram channels as sources (`0.4.0`), the referral program (`0.4.1`) and the development environment (`0.4.2`); review before publishing is
phase 24, built in `0.2.4`.

**Phase status legend:** ⬜ not started · 🟡 in progress · ✅ done. A phase's status is kept in the summary table and in the phase file, and
is updated in the change that starts or finishes it.

**Task status** is tracked per task in the task files of each phase folder. Each phase and each task has an append-only **log** so it can be resumed in a new session. The defects and improvements found in use are not a phase: they are the [issue queue](./issues/README.md).

**Estimation scale:** story points (SP), Fibonacci; 1 SP is about half a developer-day or one focused agent session; estimates include the tests the definition of done requires.

**Summary** (written from the phase files by `harness plan summary`; edit a phase file, not this table)

<!-- plan-summary:start -->
| Phase | Theme | Story points | Agent complexity | Status |
| ----- | ----- | ------------ | ---------------- | ------ |
| 1 | Project scaffolding | 22 | C1–C3 | ✅ Done |
| 2 | Domain model and the store | 14 | C2 | ✅ Done |
| 3 | News search | 26 | C2–C3 | ✅ Done |
| 4 | Post and Telegram publishing | 22 | C1–C3 | ✅ Done |
| 5 | Retention and the admin bot | 19 | C2 | ✅ Done |
| 6 | Run the first version and accept it | 45 | C1–C3 | ✅ Done |
| 7 | Hosting on the Oracle Cloud Always Free VM | 15 | C2–C3 | ✅ Done |
| 8 | News sources: several sources at once, Google News, outlets' RSS feeds, the outlets found by the runs, and fixed items filled by an API or a search | 33 | C2–C3 | ✅ Done |
| 9 | Service design: the product specification of the service for many users and its design records | 16 | C2–C3 | ✅ Done |
| 10 | Service foundation: the workspaces of the web app, the API and the runner, the store, the queue, Podman and Docker, the CI, the ports of outside services and the brand | 29 | C2 | ✅ Done |
| 11 | Bots on the service: a user's bot configured in the store, run by the API's schedules, searched, written and published by the runner's queues, with users' data requests and the shared library of sources | 48 | C1–C3 | ✅ Done |
| 12 | Accounts and the user cabinet: sign-up and sign-in with Amazon Cognito, settings, security, the sign-up's gate, limits, a user's keys, bots and their editors, runs and posts, data export, onboarding and the tutorial | 68 | C2–C3 | ✅ Done |
| 13 | Admin area: roles from a catalog of permissions, users and their limits, every bot, run and post, the sources, outlets and feeds with the library's review, the sign-up, data requests, queues and runners, a dashboard and an audit log | 68 | C1–C3 | 🟡 In progress |
| 14 | Website: the landing page, the social project's page, testimonials, documentation, legal pages and their versions, content edited by admins, which public content is visible, analytics and the cookie notice, the maintenance mode, payment stubs, "Support us", and every page checked on a phone | 36 | C1–C3 | ⬜ Not started |
| 15 | Notifications: their kinds by the product specification, stored per person, delivered live over WebSocket to the cabinet and the admin area, by email, and chosen by each person | 19 | C2–C3 | ✅ Done |
| 16 | Hosting the service: the capacity, the reverse proxy and TLS, the deployment of every service, backups and monitoring, the email sender, the move of production from 0.1.0, and the owner's acceptance | 40 | C1–C3 | 🟡 In progress |
| 17 | Payments and subscriptions: a gateway for a private person, monthly and yearly plans, the trial, promo codes, free subscriptions, the "Contact sales" plan, and billing in the cabinet | 43 | C2–C3 | ⬜ Not started |
| 18 | Support and incidents: users' reports and feature requests, incidents collected by the service with their severity, an admin board, the alarm in Telegram, and Sentry | 23 | C1–C3 | ⬜ Not started |
| 19 | Environments and domains: a hosted development environment identical to production, a deployment per environment, free domains for both, and development closed to the public | 11 | C1–C3 | ⬜ Not started |
| 20 | Referral program: partners, their links carrying a promo code, the tracking of clicks, sign-ups and payments, and the partners' rewards | 14 | C2–C3 | ⬜ Not started |
| 21 | The first result: a new user sees a real post of their bot, on the page and in a private chat of Telegram, before they bring any key or channel, and only then prepares the bot for real work | 50 | C1–C3 | ✅ Done |
| 22 | Shared bots: a user gives another user access to a bot of theirs, to see it or to edit it, by an invitation, while the bot, its keys and its costs stay the owner's, or hands the bot over | 23 | C2–C3 | ✅ Done |
| 23 | Telegram channels as sources: channels that a user's own separate bot is added to, public channels read by their web page, and channels read and searched through a user's own separate account | 26 | C2–C3 | ⬜ Not started |
| 24 | Review before publishing: a user who switches it on sees each post as built, edits its text and publishes or discards it | 17 | C2–C3 | ✅ Done |
| 25 | The bots library: a user publishes a bot with a public profile, everyone can find it, read how it is set and see its last posts, and any user can copy it to their own account | 41 | C2–C3 | ✅ Done |
| 26 | More languages: the whole service in French, German and Polish, and bots that write in them | 34 | C2–C3 | ✅ Done |
| 27 | Readers of a bot: a person with no account gets the posts of the bots an admin chose, from the service's Telegram bot, by one link and Start | 22 | C2–C3 | ✅ Done |
| 28 | Reading from outside: one door for every request that reads, with a queue, a limit and tries for each source, and fetchers that can run apart; Bing News as a second search with no key; and what sources a bot starts with and takes by itself | 35 | C2–C3 | ✅ Done |
|  | **Total of Phases 1–28** | **859** | | |
<!-- plan-summary:end -->

**Issue queue** (not a phase; its size is not in the totals above): [the open issues](./issues/README.md) and [the archived ones](./issues/archived/README.md). No count stands here:
every pull request that files or finishes an issue would rewrite it, and two such pull requests would conflict (I-121).

**Order of development.** The [releases file](./releases.md); within a phase, the `Needs` of each task give the order.

<!-- plan-releases:start -->
Current release: `0.2.3` (🟡 developing). Next: `0.3.0` (⬜ planned). The order of the releases and of their tasks: [releases](./releases.md). The flows that run them: [flows](./flows/README.md).
<!-- plan-releases:end -->

---

## Scope definition

The first version of the [product specification](../product/README.md#versions-of-the-product): the search runs on the schedule with their
criteria and deduplication, one post per run as a digest by topic in checked Ukrainian, publishing to Telegram channels only, the deletion after
the retention period, and the admin bot with its statistics and take-down; it runs on the Oracle Cloud Always Free VM (`0.1.0`, with [phase 7](./phases/phase-7-hosting/README.md)) with every external
service on a free tier ([stack](../engineering/stack.md#1-tech-stack-and-test-tooling)).

Excluded from the first version: Instagram, Facebook, Threads and X, and video for YouTube and TikTok (the [product backlog](../product/backlog.md)); any web page or
dashboard.

The service for many users ([product versions](../product/README.md#versions-of-the-product), the owner's draft of 2026-12-09): `0.2.0`, the
core, hosted with TLS: accounts, a user's own bots and the first pages of the admin area, for invited testers; then `0.2.1`, the audit log, the dashboard and a copy of the owner's bot on a test channel;
`0.2.2`, the notifications; `0.2.3`, the first result and the easy start for a new user;
`0.2.4`, the owner's findings on the admin area and a bot's setup, the history of the use of resources,
presets of limits and review before publishing; `0.2.5`, the public website with the legal pages, and people let in by small groups; `0.2.6`, the rest of
the admin area (the owner's split of 2026-12-17); `0.2.7`, Russian as the third language; `0.2.8`, the emails from the service's own sender; `0.2.9`, the history of a bot's versions, and French, German and Polish; `0.2.10`, the owner's findings in `0.2.9`; `0.2.11`, shared bots and the length of a bot's sentence as a limit; `0.2.12`, people without an account who get a bot's posts; `0.2.13`, the landing page's bots and its intro video chosen for each language; `0.2.14`, the test post of a digest to its readers too; `0.2.15`, one way of reading from outside, with a queue for each source; `0.2.16`, Bing News, the sources that bots start with and take, and the page of the defaults; `0.3.0`, payments, with buying closed; `0.3.1`, support and incidents; `0.3.2`, the opening made ready; `0.3.3`, the owner's findings in the admin area;
`0.4.0`, Telegram channels as sources; `0.4.1`, the referral program; `0.4.2`, a development environment. Its open questions are the product register's Q9–Q35 and the
[engineering questions](./cross-cutting/open-questions.md) T1–T17, answered in the design records of phase 9 (and 17.1, 18.1, 19.1, 20.1)
before the work they shape. Excluded: the other networks and video (the backlog), and an agent that writes the configuration of a fixed item.

---

## Gates

Before the first version is used for real channels:

- Every core user flow has its end-to-end spec: the scheduled digest (4.6), the retention deletion (5.2), the statistics (5.5) and the take-down (5.6).
- The CI runs every check of the definition of done on each pull request (1.5, 1.8).
- The search design and its free-tier budget are accepted (3.1).
- The acceptance run on the owner's machine, with the free-tier use measured, passes (6.4); the deployment guide is followed on the VM (6.2) in phase 7.

Before the service for many users takes its first invited testers (`0.2.0`):

- The product specification and design records 0002 to 0008 are accepted by the owner (9.1–9.8).
- The CI runs every check of every workspace (10.7).
- Users' tokens are stored encrypted and never returned (11.2); every admin endpoint is guarded by a permission (13.1).
- The website answers only over HTTPS (16.2); the database is backed up and a restore was tried (16.4).
- The owner accepts the core in part (16.6); the full acceptance (16.9) was closed by the owner's word on 2027-01-01, without a walk through it ([log](./phases/phase-16-service-hosting/16.9.log.md)).

Before the owner's real channel is published by the service: the owner has said that `0.1.1` is out of support, and production moves from `packages/bot` with no run missed or doubled (16.5).

Before the first group of the waiting list is let in (after `0.3.2`): the owner has accepted the whole service (16.9, closed by their word on 2027-01-01), the privacy policy and the terms are published and accepted at the sign-up (14.5), with the operator's name and address filled in, and the emails go out by the service's own sender or Cognito's limit is known to hold (16.7).

Before each next group, whose size the owner chooses: the group before has used the service for about a week, and the owner has looked at how many got a first post, what failed, and how much of the free tiers was used (21.7, 13.7).

Before the waiting list is switched off and the sign-up is open to everyone (after `0.3.2`): the owner has accepted the whole service (16.9), users can report a problem and the service collects its incidents (phase 18), the payments work or the owner opens it without them, and the groups before have shown what the free tiers carry.

Before the service takes a payment (after `0.3.2`): the gateway's record is accepted (0009, done on 2026-12-31), what it rests on is proved in a test store (17.1), a payment is tried in the gateway's test mode on the owner's machine (17.3), since the development environment comes later (`0.4.2`), the support works (phase 18), the service is on production with buying closed (17.14), and the gateway has approved the store by that live site (17.13). A lawyer's check of the legal pages is optional (the owner, 2026-12-31).

---

## Resuming work in a new session

"Start Phase N", "Continue Phase N", "Work the issue queue", "Fix I-<n>"; the phrase approves the pull requests of the named phases and issues. The session reads the phase index and the file of its task first (the session protocol of the method); to work the issue queue it reads the [open issues](./issues/README.md) and the file of the issue.

---

## Contents

- Cross-cutting: the [risk register](./cross-cutting/risk-register.md), the [design records](./cross-cutting/decisions/README.md), the
  [engineering questions of releases 0.2.0 to 0.4.0](./cross-cutting/open-questions.md), the [definition of done](../../harness/core/plan/definition-of-done.md) and the [guiding principles](../../harness/core/plan/guiding-principles.md).
- Work logs: each phase's `log.md` in its folder, linked from its index, and a log beside each task.
- Records of the work no task covers: the [off-plan record](./off-plan/README.md).
- Phases (written by the plan-summary command):

<!-- plan-contents:start -->
- [Phase 1 — Project scaffolding (22 SP)](./phases/phase-1-project-scaffolding/README.md)
- [Phase 2 — Domain model and the store (14 SP)](./phases/phase-2-domain-and-store/README.md)
- [Phase 3 — News search (26 SP)](./phases/phase-3-news-search/README.md)
- [Phase 4 — Post and Telegram publishing (22 SP)](./phases/phase-4-post-publishing/README.md)
- [Phase 5 — Retention and the admin bot (19 SP)](./phases/phase-5-retention-and-admin-bot/README.md)
- [Phase 6 — Run the first version and accept it (45 SP)](./phases/phase-6-deployment/README.md)
- [Phase 7 — Hosting on the Oracle Cloud Always Free VM (15 SP)](./phases/phase-7-hosting/README.md)
- [Phase 8 — News sources: several sources at once, Google News, outlets' RSS feeds, the outlets found by the runs, and fixed items filled by an API or a search (33 SP)](./phases/phase-8-news-sources/README.md)
- [Phase 9 — Service design: the product specification of the service for many users and its design records (16 SP)](./phases/phase-9-service-design/README.md)
- [Phase 10 — Service foundation: the workspaces of the web app, the API and the runner, the store, the queue, Podman and Docker, the CI, the ports of outside services and the brand (29 SP)](./phases/phase-10-service-foundation/README.md)
- [Phase 11 — Bots on the service: a user's bot configured in the store, run by the API's schedules, searched, written and published by the runner's queues, with users' data requests and the shared library of sources (48 SP)](./phases/phase-11-bots-on-the-service/README.md)
- [Phase 12 — Accounts and the user cabinet: sign-up and sign-in with Amazon Cognito, settings, security, the sign-up's gate, limits, a user's keys, bots and their editors, runs and posts, data export, onboarding and the tutorial (68 SP)](./phases/phase-12-accounts-and-cabinet/README.md)
- [Phase 13 — Admin area: roles from a catalog of permissions, users and their limits, every bot, run and post, the sources, outlets and feeds with the library's review, the sign-up, data requests, queues and runners, a dashboard and an audit log (68 SP)](./phases/phase-13-admin-area/README.md)
- [Phase 14 — Website: the landing page, the social project's page, testimonials, documentation, legal pages and their versions, content edited by admins, which public content is visible, analytics and the cookie notice, the maintenance mode, payment stubs, "Support us", and every page checked on a phone (36 SP)](./phases/phase-14-website/README.md)
- [Phase 15 — Notifications: their kinds by the product specification, stored per person, delivered live over WebSocket to the cabinet and the admin area, by email, and chosen by each person (19 SP)](./phases/phase-15-notifications/README.md)
- [Phase 16 — Hosting the service: the capacity, the reverse proxy and TLS, the deployment of every service, backups and monitoring, the email sender, the move of production from 0.1.0, and the owner's acceptance (40 SP)](./phases/phase-16-service-hosting/README.md)
- [Phase 17 — Payments and subscriptions: a gateway for a private person, monthly and yearly plans, the trial, promo codes, free subscriptions, the "Contact sales" plan, and billing in the cabinet (43 SP)](./phases/phase-17-payments/README.md)
- [Phase 18 — Support and incidents: users' reports and feature requests, incidents collected by the service with their severity, an admin board, the alarm in Telegram, and Sentry (23 SP)](./phases/phase-18-support-and-incidents/README.md)
- [Phase 19 — Environments and domains: a hosted development environment identical to production, a deployment per environment, free domains for both, and development closed to the public (11 SP)](./phases/phase-19-environments-and-domains/README.md)
- [Phase 20 — Referral program: partners, their links carrying a promo code, the tracking of clicks, sign-ups and payments, and the partners' rewards (14 SP)](./phases/phase-20-referral-program/README.md)
- [Phase 21 — The first result: a new user sees a real post of their bot, on the page and in a private chat of Telegram, before they bring any key or channel, and only then prepares the bot for real work (50 SP)](./phases/phase-21-first-result/README.md)
- [Phase 22 — Shared bots: a user gives another user access to a bot of theirs, to see it or to edit it, by an invitation, while the bot, its keys and its costs stay the owner's, or hands the bot over (23 SP)](./phases/phase-22-shared-bots/README.md)
- [Phase 23 — Telegram channels as sources: channels that a user's own separate bot is added to, public channels read by their web page, and channels read and searched through a user's own separate account (26 SP)](./phases/phase-23-telegram-channels/README.md)
- [Phase 24 — Review before publishing: a user who switches it on sees each post as built, edits its text and publishes or discards it (17 SP)](./phases/phase-24-review-before-publishing/README.md)
- [Phase 25 — The bots library: a user publishes a bot with a public profile, everyone can find it, read how it is set and see its last posts, and any user can copy it to their own account (41 SP)](./phases/phase-25-bots-library/README.md)
- [Phase 26 — More languages: the whole service in French, German and Polish, and bots that write in them (34 SP)](./phases/phase-26-more-languages/README.md)
- [Phase 27 — Readers of a bot: a person with no account gets the posts of the bots an admin chose, from the service's Telegram bot, by one link and Start (22 SP)](./phases/phase-27-readers-of-a-bot/README.md)
- [Phase 28 — Reading from outside: one door for every request that reads, with a queue, a limit and tries for each source, and fetchers that can run apart; Bing News as a second search with no key; and what sources a bot starts with and takes by itself (35 SP)](./phases/phase-28-reading-from-outside/README.md)
<!-- plan-contents:end -->
