[← Development plan](../../README.md)

# Phase 15 — Notifications: their kinds by the product specification, stored per person, delivered live over WebSocket to the cabinet and the admin area, by email, and chosen by each person (19 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The admin chat of 0.1.0 tells the owner when a run fails, a post is rejected or not delivered. In the service each user learns this about their
own bots, and the admins about the service, in the web app and live. The kinds are Q21; the channel is record 0007's. Release: `0.2.2` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [15.1](./15.1.md) | Add the notifications module: the kinds of Q21, stored per recipient with read and unread, emitted by the events of runs, posts and accounts, and read through the API | C2 | 3 | ✅ |
| [15.2](./15.2.md) | Deliver notifications live: a WebSocket gateway with an authenticated connection, the rooms of a user and of the admins, reconnects, and what was missed | C3 | 3 | ✅ |
| [15.3](./15.3.md) | Show the notification centre in the cabinet and the admin area: the bell with the unread count, the list, mark all read, and a toast for a new one | C2 | 3 | ✅ |
| [15.4](./15.4.md) | Let users and admins choose their notifications: by group and by event, in the app and by email separately, with the events that cannot be switched off | C2 | 3 | ✅ |
| [15.5](./15.5.md) | Send notifications by email through the `EmailSender` port on Amazon SES: the templates in both languages, an unsubscribe link per group, and the email log of sent emails, bounces and complaints for admins | C2 | 3 | ✅ |
| [15.6](./15.6.md) | Let an admin send a notice to every user, in the app and by email | C2 | 2 | ✅ |
| [15.7](./15.7.md) | Send the admins' events that cannot wait to the alarm chat in Telegram, through the `AlarmChannel` port, each with the colour of its severity | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A failed run of a user's bot shows a notification in that user's cabinet within seconds without a reload, and only there; an admin's
notification reaches every admin with the permission; a notification missed while offline is shown at the next sign-in; read and unread are kept.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
