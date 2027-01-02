[← Development plan](../../README.md)

# Phase 18 — Support and incidents: users' reports and feature requests, incidents collected by the service with their severity, an admin board, the alarm in Telegram, and Sentry (23 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Users report a problem or ask for a feature from the cabinet; the service collects its own problems (failed requests, failed runs and stages,
dead letters, strange results) as incidents, grouped and given a severity; admins handle both on one board, and the serious ones reach the admin
chat in Telegram if one is connected. What is built here and what is a tool is in [record 0010](../../cross-cutting/decisions/0010-support-and-incidents.md), accepted by the owner. Release: `0.3.1` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [18.1](./18.1.md) | Design record 0010 — support and incidents: built in the service or with tools, what is collected automatically, and how a severity is given | C3 | 2 | ✅ |
| [18.2](./18.2.md) | Let users report a problem or ask for a feature from the cabinet, with its context, and follow their reports' status | C2 | 5 | ✅ |
| [18.3](./18.3.md) | Collect incidents automatically: failed requests, failed runs and stages, dead letters and strange results, grouped by fingerprint, with a severity | C3 | 5 | ✅ |
| [18.4](./18.4.md) | Handle reports and incidents on one admin board: triage, status, severity, the person who handles it, and the link to the user or the bot | C2 | 3 | ✅ |
| [18.5](./18.5.md) | Send the incidents above a severity to the admin chat in Telegram, when one is connected, once per incident | C2 | 2 | ⬜ |
| [18.6](./18.6.md) | Tell users when the status of their report changes | C1 | 1 | ⬜ |
| [18.7](./18.7.md) | Report errors to Sentry behind the `ErrorReporter` port: the web app, the API and the runner, in Sentry's EU region, without personal data | C2 | 2 | ✅ |
| [18.8](./18.8.md) | Name one address of support, apart from the contact of the legal pages, and lead there everyone who has no other way to write | C2 | 2 | ✅ |
| [18.9](./18.9.md) | Say in the privacy policy what the support keeps and what Sentry gets, as a new version that every user accepts | C2 | 1 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A user sends a report with its context and sees its status change; a failing endpoint and a failing run each make one incident however often
they repeat, with the severity of the rules; an incident above the threshold reaches the admin chat once; admins triage both kinds on one board.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
