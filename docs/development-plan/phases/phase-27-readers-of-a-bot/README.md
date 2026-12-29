[← Development plan](../../README.md)

# Phase 27 — Readers of a bot: a person with no account gets the posts of the bots an admin chose, from the service's Telegram bot, by one link and Start (22 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-28. The service's Telegram bot writes only to the private chat of a user of the service, with that user's own posts. This phase lets an admin invite
people from outside, who neither sign up nor set anything, to get the posts of the admin's bots ([the readers of a bot](../../../product/readers.md)). The first of them are a few people who
find a phone hard to use, so every page and message of theirs is kept to what they need. It builds on the joining of a chat (21.3) and the personal digest (21.13). Release: `0.2.12` ([releases](../../releases.md)).

Left for later, not planned: invitations made by users for their own bots, and the button to stop that comes with them ([backlog](../../../product/backlog.md#readers-invited-by-users)).

**Execution order:** 27.1 first; then 27.2, 27.3 and 27.5 side by side; then 27.4 and 27.6.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [27.1](./27.1.md) | Keep the readers and their invitation links, and let a person become a reader by Start in the service's Telegram bot, with an account or without | C3 | 5 | ✅ |
| [27.2](./27.2.md) | Send a bot's post to several private chats: written once, each reader's sending by itself, whatever key the post was made on | C3 | 5 | ✅ |
| [27.3](./27.3.md) | Give the admin area its page of readers: the list with its filters, the links to make, copy and cancel, and what an admin does with a reader | C2 | 5 | ✅ |
| [27.4](./27.4.md) | Show a bot's readers on its page of channels: the owner's own chat as one entry, readers added and removed, and a link for this bot | C2 | 3 | ⬜ |
| [27.5](./27.5.md) | Make the page of an invitation, which opens the bot in Telegram by itself, and keeps the logo, one line and one button where the browser does not let it | C2 | 2 | ✅ |
| [27.6](./27.6.md) | Tell of the readers in the privacy policy, the export and the erasure of an account, and the guide of the admins | C2 | 2 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** An admin makes a link for a bot in Ukrainian and copies it; a person with no account opens it on a phone, straight in Telegram or through the page that opens Telegram by itself, presses Start, reads one message in Ukrainian, and gets the
bot's next scheduled post; the admin sees them in the list, adds them to a second bot in another language after a warning, takes them out and adds them back; a removed person does not return by
the old link; a chat that blocked the bot fails neither the run nor the other readers' posts; a bot whose owner has no permission sends to no reader, and one whose owner is on the service's keys still does; nothing on a reader's way shows a button or a command to stop.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
