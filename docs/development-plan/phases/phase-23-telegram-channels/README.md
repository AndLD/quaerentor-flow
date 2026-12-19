[← Development plan](../../README.md)

# Phase 23 — Telegram channels as sources: channels connected by their owners, public channels read by their web page, and channels read and searched through a user's own Telegram account (21 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

A bot searches websites, feeds and the news today, while much of what a user follows is written in Telegram first. Asked by the owner on 2026-12-19, with three ways to read a channel, each with its own
reach and its own risk: the channel's owner adds the service's bot (1), the public web page `t.me/s/<channel>` (2), and a Telegram account that a user connects (3).

**Telegram's terms stand against the second and the third.** They [forbid](https://telegram.org/tos/content-licensing) the harvesting and the aggregation of its data for the development or the deployment of AI, and
the service gives every item to a language model; the whole service lives on Telegram. So the design record comes first and stops for the owner, way 1 is built whatever it says, and ways 2 and 3 are built only
when it says yes. Release: `0.2.7` ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [23.1](./23.1.md) | Design record 0014 — Telegram channels as sources: which of the three ways the service offers under Telegram's terms, and how a connected account is guarded | C3 | 2 | ⬜ |
| [23.2](./23.2.md) | Add the Telegram channel as a kind of source: in the library, in a bot's sources and in the search run, behind one port for every way of reading it | C2 | 3 | ⬜ |
| [23.3](./23.3.md) | Let a channel's owner connect it by adding the service's Telegram bot, and read its new posts from then on (way 1) | C3 | 3 | ⬜ |
| [23.4](./23.4.md) | Read a public channel from its web page `t.me/s/<channel>`, if record 0014 allows it (way 2) | C2 | 3 | ⬜ |
| [23.5](./23.5.md) | Let a user connect a Telegram account of their own by QR code, kept as a secret that only the runners open, with what it may do closed and one press to end it, if record 0014 allows it (way 3) | C3 | 5 | ⬜ |
| [23.6](./23.6.md) | Read and search channels through a user's connected account, for that user's bots alone and within Telegram's limits (way 3) | C3 | 3 | ⬜ |
| [23.7](./23.7.md) | Give the admins a switch for each way of reading channels, with its use and its refusals, and say in the documentation and the legal pages what is read and how | C2 | 2 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A channel whose owner connected it gives its new posts to a bot's next run, and stops at the owner's word; the ways that record 0014 allows work in the same form and are each switched off
by an admin at once; no message of a private chat is ever read or stored; the record says what was decided about Telegram's terms, and by whom.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
