[← Development plan](../../README.md)

# Phase 11 — Bots on the service: a user's bot configured in the store, run by the API's schedules, searched, written and published by the runner's queues, with users' data requests and the shared library of sources (48 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

What `packages/bot` does for the owner's one configuration, the service does for every bot of every user: the owner-edited files and some
environment values become a bot's configuration in the store, the API schedules each bot's runs and keeps the limits, and the runner's three
stages (search, AI, publishing) take them from their queues, each retried with backoff. The rules of 0.1.0 (the time window, the selection,
deduplication, the post's layout and split, the retention) move into the new modules with their tests; `packages/bot` stays as a frozen
reference (record 0002). Release: `0.2.0-dev.2` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [11.1](./11.1.md) | Store a user's bot and its configuration: topics and queries, include and exclude words, the fixed items, the sources, the language, the time zone, the schedule and the retention, and its destinations with a template each, validated as the owner-edited files of 0.1.0 | C3 | 5 | ✅ |
| [11.2](./11.2.md) | Keep a bot's Telegram token and the user's API keys encrypted at rest by record 0008: a hybrid post-quantum scheme that only the runners decrypt, never returned by the API, never logged, the keys rotated by their id | C3 | 5 | ✅ |
| [11.3](./11.3.md) | Orchestrate the runs in the API: each bot's schedule, run now, pause and resume, the limit of runs in 24 hours, and the run's record with its stages | C3 | 5 | ✅ |
| [11.4](./11.4.md) | Move the search stage into the runner: every enabled source, the outlets and feeds, the candidates' records, as a consumer of its queue | C3 | 5 | ✅ |
| [11.5](./11.5.md) | Move the AI stage into the runner: the selection, the deduplication, the writing, the language check and its correction, and the fixed items | C3 | 5 | ✅ |
| [11.6](./11.6.md) | Move the publishing stage into the runner: publish to a bot's channels with its own token, the split, a post not delivered and its resend, the take-down, and the deletion after the retention period | C3 | 5 | ✅ |
| [11.7](./11.7.md) | Group the runners: a runner takes only the bots of its group (its IP address or its proxy), so that more runners can run on other hosts | C2 | 2 | ✅ |
| [11.8](./11.8.md) | Migrate the data and the configuration of 0.1.0 into the owner's bot of the service: a script that is idempotent and dry-run first | C2 | 3 | ✅ |
| [11.9](./11.9.md) | Keep `packages/bot` as a frozen reference: out of the deployment and the root scripts by record 0002, with a README that says so | C1 | 1 | ✅ |
| [11.10](./11.10.md) | Run users' data requests in the runner, guarded: HTTPS only, the address checked after DNS and after every redirect, a 10 s timeout, a 1 MB answer, the value taken by a JSON path or a selector, the headers decrypted only there, and the global block list of domains | C3 | 5 | ✅ |
| [11.11](./11.11.md) | Keep a shared, tagged library of sources and outlets: a user's source joins it anonymously unless marked private, suggested to others only after an admin's approval or its use by several bots, tags proposed by the model, and dead feeds marked by a periodic check | C3 | 5 | ✅ |
| [11.12](./11.12.md) | Write a bot's post in the bot's own time zone: the dates of the header and of the run's window, the moment and the part of the day of a prompt, and the dates and days of the fixed items | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A bot created through the API with the owner's configuration of 0.1.0 runs on its schedule and on request, and its post reaches its channel
through its own Telegram token, with the same layout and checks as 0.1.0; a stage that fails is retried and the run's record names the stage
that failed; a sixth run in 24 hours is refused; the token is stored encrypted and never returned; the data of 0.1.0 is migrated into the
owner's bot by a script run twice with the same result.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
