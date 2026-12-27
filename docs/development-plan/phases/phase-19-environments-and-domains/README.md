[← Development plan](../../README.md)

# Phase 19 — Environments and domains: a hosted development environment identical to production, a deployment per environment, free domains for both, and development closed to the public (11 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Until `0.4.2` the only hosted environment is production. A development environment identical to it, with its own domain, user pool,
database, keys and bots, receives `develop`, so that every later change is tried there first. The owner wants free domains
while the project is not launched (Q34); a domain for production is already needed by `0.2.0` (TLS and Cognito, record 0006). Release: `0.4.2` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [19.1](./19.1.md) | Design record 0011 — the development environment and the domains: a host identical to production, its own resources, who may use it, and the free domains of both environments | C3 | 2 | ⬜ |
| [19.2](./19.2.md) | Provision the development environment by record 0011: the host, its user pool, database, queue, keys and Telegram bots | C2 | 3 | ⬜ |
| [19.3](./19.3.md) | Deploy per environment: `develop` to development and `main` to production, each with the secrets of its GitHub environment | C2 | 3 | ⬜ |
| [19.4](./19.4.md) | Serve the development environment over HTTPS on its domain, with the reverse proxy and certificates of production | C2 | 2 | ⬜ |
| [19.5](./19.5.md) | Close the development environment to the public: sign-up off, the admins and invited testers only, `noindex` on every page, a `robots.txt` that disallows everything, and no analytics | C1 | 1 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A merge into `develop` deploys the development environment and a merge into `main` production; both answer over HTTPS on their domains;
the development environment has its own user pool, database, keys and Telegram bots, and nothing of it reaches production's channels.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
