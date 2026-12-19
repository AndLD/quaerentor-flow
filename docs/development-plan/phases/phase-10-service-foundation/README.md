[← Development plan](../../README.md)

# Phase 10 — Service foundation: the workspaces of the web app, the API and the runner, the store, the queue, Podman and Docker, the CI, the ports of outside services and the brand (29 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The skeleton of the service that every later phase fills: the workspaces of the web app (Next.js and shadcn/ui), of the API (Nest.js, a
modular monolith) and of the runner, the store and the queue of records 0003 and 0004, compose files that start everything under Podman or
Docker, and a CI that checks each workspace with the gates of 0.1.0. No product feature is built here; the bot of 0.1.0 keeps running on
production untouched. Release: `0.2.0-dev.1` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [10.1](./10.1.md) | Create the workspaces of the API (Nest.js, the modules of record 0002 with their boundaries checked) and of the runner, with lint, typecheck, tests and the coverage gate | C2 | 5 | ✅ |
| [10.2](./10.2.md) | Create the web app: Next.js with shadcn/ui, the routes of the public site, the cabinet and the admin area, Ukrainian and English, a responsive shell, and its error pages | C2 | 3 | ✅ |
| [10.3](./10.3.md) | Make the contract between the web app and the API typed: the API's OpenAPI document, a generated client, and shared validation of the requests | C2 | 3 | ✅ |
| [10.4](./10.4.md) | Add the store of the service by record 0003: its schema and ORM, migrations run at start, and integration tests against a container | C2 | 3 | ✅ |
| [10.5](./10.5.md) | Add the queue by record 0004: ports to send and consume, exponential retries, dead letters, idempotent handlers, and integration tests | C2 | 3 | ✅ |
| [10.6](./10.6.md) | Run every service with one command under Podman and under Docker: compose files, the environment files per service, and the guide | C2 | 3 | ✅ |
| [10.7](./10.7.md) | Update the CI and the harness for several workspaces: a job per workspace, the coverage gate of each, the images built, and the profile's required checks | C2 | 3 | ✅ |
| [10.8](./10.8.md) | Share the configuration, the logger and the health checks across the service: validated environment, pino with a correlation id through the queues, and health and readiness endpoints | C2 | 2 | ✅ |
| [10.9](./10.9.md) | Keep every outside service behind a port: the catalog of ports and their adapters, and a lint rule that refuses an outside SDK imported anywhere but its adapter | C2 | 2 | ✅ |
| [10.10](./10.10.md) | Apply the brand of Q27 to the web app: the palette and gradient, the light and dark themes, the status colours, the fonts, the logo and the favicons from the owner's archives | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** One command starts the web app, the API, the runner, the database and the queue on the owner's machine under Podman, and the same files
under Docker; the API answers its health check and the web app shows its shell in Ukrainian and English at phone and desktop widths; a test
message goes through the queue, fails, is retried with backoff and lands in the dead letters; the CI runs lint, typecheck, boundaries, the tests
with the coverage gate and the end-to-end specs of every workspace, and the profile's required checks name them.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
