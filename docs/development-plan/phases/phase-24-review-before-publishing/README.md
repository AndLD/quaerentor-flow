[← Development plan](../../README.md)

# Phase 24 — Review before publishing: a user who switches it on sees each post as built, edits its text and publishes or discards it (17 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-21. A bot publishes on its own, and its user cannot touch a post before it is in the channel. This phase adds an optional step
([review before publishing](../../../product/publishing.md#review-before-publishing)), off by default: the post is built by the template, waits, and goes
out when its user says so. It comes after the channels' modes (21.14) and the service's Telegram bot (21.3). Release: `0.2.4`, and 24.4 in `0.2.5` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [24.1](./24.1.md) | Hold a bot's post for review when its user asks: the switch, the waiting post of each channel, its expiry and what the run records | C3 | 5 | ✅ |
| [24.2](./24.2.md) | Show the posts that wait in the cabinet, where their user edits the text of each channel, publishes or discards them | C2 | 5 | ✅ |
| [24.3](./24.3.md) | Tell a bot's user that a post waits for review, in the website, by email and in their private chat of Telegram | C2 | 2 | ✅ |
| [24.4](./24.4.md) | Let a bot's user choose what happens to a post that waits for review: how long it waits, no expiry at all, publishing or dropping it at the end, and whether its items are freed | C2 | 5 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A user switches the review on, a scheduled run leaves a post waiting and they are told; they change a title, publish, and the channel
shows the changed text once; the run says who published it and that it was edited; a post that nobody touches for 24 hours is never published; a bot
with the switch off publishes as before; a user sets how long a post waits, or no expiry, and whether it is published or dropped at the end and its items freed (24.4).

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
