[← Development plan](../../README.md)

# Phase 23 — Telegram channels as sources: channels that a user's own separate bot is added to, public channels read by their web page, and channels read and searched through a user's own separate account (26 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

A bot searches websites, feeds and the news today, while much of what a user follows is written in Telegram first. Asked by the owner on 2026-12-19, with three ways to read a channel, each with its own
reach and its own risk: a separate Telegram bot of the user's own, which the channel's admin adds (1), the public web page `t.me/s/<channel>` (2), and a separate, new Telegram account of the user's own (3).

**The service's own Telegram bot has no part in it** (the owner, 2026-12-19): it never reads, looks for or joins a channel as a source. Each user brings a bot and an account made for this alone, so that what Telegram does to one of them touches neither the service's bot nor the bots that publish. For the same reason **all the reading goes out by a fetcher of its own** (23.8), with an address and keys apart from the main one.

**The system that reads is not built here** (the owner, 2026-12-30): the queue, the limits, the tries, the fetchers and the page of the admins come with `0.2.15` ([phase 28](../phase-28-reading-from-outside/README.md), [record 0015](../../cross-cutting/decisions/0015-reading-from-outside.md)), and all three ways use them as any other source does; so 23.2 starts after that release. This phase brings what is Telegram's own: the channels, the users' bots and accounts with their keys, and the limits that suit Telegram.

**Telegram's terms stand against the second and the third.** They [forbid](https://telegram.org/tos/content-licensing) the harvesting and the aggregation of its data for the development or the deployment of AI, and
the service gives every item to a language model. The terms bind the service as well as the user, whoever's bot or account reads. **The owner decided on 2026-12-30 to deliver all three ways anyway, and accepts the risk;** the design record (23.1) holds the warning and the decision, and still comes first, for how a connected account is guarded. Release: `0.4.0` ([releases](../../releases.md)).

**Execution order:** 23.1, 23.2, 23.8, 23.3, 23.4, 23.5, 23.6, 23.9, 23.7: the fetcher for Telegram comes before the first way that reads.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [23.1](./23.1.md) | Design record 0014 — Telegram channels as sources: all three ways are built by the owner's word, with the risk of Telegram's terms written down, and how a connected account is guarded | C3 | 2 | ⬜ |
| [23.2](./23.2.md) | Add the Telegram channel as a kind of source: in the library, in a bot's sources and in the search run, behind one port for every way of reading it | C2 | 3 | ⬜ |
| [23.3](./23.3.md) | Let a user connect a separate Telegram bot of their own for reading, and read the new posts of every channel it is added to (way 1) | C3 | 3 | ⬜ |
| [23.4](./23.4.md) | Read a public channel from its web page `t.me/s/<channel>` (way 2) | C2 | 2 | ⬜ |
| [23.5](./23.5.md) | Let a user connect a separate, new Telegram account of their own by QR code, kept as a secret that only its fetcher opens, with what it may do closed and one press to end it (way 3) | C3 | 5 | ⬜ |
| [23.6](./23.6.md) | Read and search channels through a user's connected account, for that user's bots alone and within Telegram's limits (way 3) | C3 | 3 | ⬜ |
| [23.7](./23.7.md) | Give the admins a switch for each way of reading channels, with its use and its refusals, and say in the documentation and the legal pages what is read and how | C2 | 2 | ⬜ |
| [23.8](./23.8.md) | Set up a fetcher for Telegram on a server and an address of its own, that alone opens the users' reading bots and accounts, so that what Telegram does to its address touches neither the publishing nor the website | C3 | 3 | ⬜ |
| [23.9](./23.9.md) | Move the connected accounts from one fetching server to another, by their key or by a new sign-in of their users, as an admin chooses each time, with a wait before the new server begins (way 3) | C3 | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A channel that a user's own separate bot was added to gives its new posts to a bot's next run, and stops when the bot is put out; the service's own Telegram bot takes part in none of the ways; all three ways work in the same form and are each switched off
by an admin at once; no message of a private chat is ever read or stored; the record says what was decided about Telegram's terms, and by whom.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
