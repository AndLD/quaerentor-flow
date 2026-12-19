[← Development plan](../../README.md)

# Phase 9 — Service design: the product specification of the service for many users and its design records (16 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Release `0.2.0` turns news-bot into a service for many users: a website where a person signs up and runs bots of their own, an admin
area, and a backend that runs the bots ([the owner's draft](../../../product/archived/draft-release-0.2.0-0.4.0.txt), 2026-12-09). The choices it
needed were the [product questions](../../../product/open-questions.md) Q9–Q35 and the [engineering questions](../../cross-cutting/open-questions.md) T1–T17, which the owner answered on 2026-12-10 and 2026-12-11, all but Q23 and T17. This phase records the
owner's answers before any code: the product specification of the service, and one [design record](../../cross-cutting/decisions/README.md) for each costly choice. Every
later phase of `0.2.0` builds on these records, so each task here is accepted by the owner, not by an orchestrator. Release: `0.2.0-dev.1` ([releases](../../releases.md)).

**Execution order:** 9.1 first (the product decisions shape the records), then 9.2 (the architecture), then 9.3 to 9.8 in any order.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [9.1](./9.1.md) | Write the product specification of the service for many users: accounts, a user's bots, plans and limits, the cabinet, the admin area and its roles, notifications, the website and its legal pages | C3 | 5 | ✅ |
| [9.2](./9.2.md) | Design record 0002 — the architecture: the bounded contexts and modules of the modular monolith, the runner and its queues, the fate of `packages/bot`, the repository layout | C3 | 3 | ✅ |
| [9.3](./9.3.md) | Design record 0003 — the store: MongoDB or PostgreSQL, the ORM, where the database runs, and how the data of 0.1.0 moves | C2 | 1 | ✅ |
| [9.4](./9.4.md) | Design record 0004 — the queue: BullMQ, RabbitMQ, Kafka or Amazon SQS/SNS, with retries, dead letters and the schedules | C2 | 1 | ✅ |
| [9.5](./9.5.md) | Design record 0005 — identity and access: Amazon Cognito for users and admins, the sign-in pages, the email sender, and the role-based access model with its first permissions | C2 | 2 | ✅ |
| [9.6](./9.6.md) | Design record 0006 — hosting, edge and TLS: the capacity for every service, Nginx, Caddy or ngrok, the certificates, the domain of production, Podman and Docker, the infrastructure as code | C3 | 2 | ✅ |
| [9.7](./9.7.md) | Design record 0007 — the web application: one Next.js app with the public site, the cabinet and the admin area, shadcn/ui, i18n in Ukrainian and English, mobile layouts, real-time notifications and its end-to-end tests | C2 | 1 | ✅ |
| [9.8](./9.8.md) | Design record 0008 — the secrets and the costs of users' bots: the Telegram tokens encrypted at rest, and whose keys the search and the language model use | C2 | 1 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The product specification describes the service (accounts, bots, limits, the cabinet, the admin area with its roles, the notifications, the
website, the maintenance mode and the legal pages) with no open question of releases `0.2.0` left in the register; design records 0002 to 0008
are `accepted` by the owner; the [engineering questions](../../cross-cutting/open-questions.md) T1–T17 are answered and deleted from it; the stack file names the tools chosen.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
