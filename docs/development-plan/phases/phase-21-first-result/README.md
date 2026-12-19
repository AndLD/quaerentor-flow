[← Development plan](../../README.md)

# Phase 21 — The first result: a new user sees a real post of their bot, on the page and in a private chat of Telegram, before they bring any key or channel, and only then prepares the bot for real work (50 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The first setup (12.10) asks a new user for a key of Gemini, a bot of Telegram and a channel before the first post. A person who is not technical
gives up there, or gets tired before they see whether the service does what they need. Asked by the owner on 2026-12-19: the setup makes a bot and
runs it at once on the service's own keys (the **test mode**); the post is shown on the page and comes to the user's private chat from the service's own Telegram bot.
Then the user changes the bot and tries again, or goes on to real work, and a second guide leads them to their keys and their channel. It comes
before the public pages are written and the first strangers are let in (`0.2.4`), since that is when people with no help from the owner arrive. Release: `0.2.3`, two tasks later
([releases](../../releases.md)).

**Execution order:** 21.1, 21.2, 21.3, 21.4, 21.16, 21.9, 21.8, 21.5, 21.7, 21.10, 21.13, 21.14, 21.6, 21.12, 21.17: the setup needs the guards, the bot made from a sentence and the wider search, and the second guide needs the managed bots and the personal digest. The first post (to 21.7) is `0.2.3-dev.1`, the way to real work (to 21.12) `0.2.3-dev.2`, and 21.17 accepts `0.2.3`. 21.11 comes with the landing page (`0.2.4`) and 21.15 later (`0.2.5`).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [21.1](./21.1.md) | Design record 0013 — the test mode: whose keys a test run spends, its limits, the service's Telegram bot, and what makes the way to real work shorter | C3 | 2 | ⬜ |
| [21.2](./21.2.md) | Give the test runs the service's own keys: kept as the users' keys are, chosen for a run, counted against a cap, and taken out of use when spent or refused | C3 | 3 | ⬜ |
| [21.3](./21.3.md) | Join a user to the service's Telegram bot by one press, so that it can write to their private chat, and let them leave it | C2 | 3 | ⬜ |
| [21.4](./21.4.md) | Run a bot in the test mode: a real run whose post is shown on the page and sent to the user's private chat, takes no item for good, and has limits of its own | C2 | 3 | ⬜ |
| [21.5](./21.5.md) | Shorten the first setup to the bot and its test run, and let the user choose then: change the bot and try again, or prepare it for real work | C2 | 5 | ⬜ |
| [21.6](./21.6.md) | Guide a user from the test mode to real work: their keys, their Telegram bot, their channel and the schedule, as a list of steps that says what is done | C2 | 3 | ⬜ |
| [21.7](./21.7.md) | Show the admins how the service's own resources do: each key and the Telegram bot checked, their use and what is left in charts, and the alarm before one ends | C2 | 3 | ⬜ |
| [21.8](./21.8.md) | Let a test run search with Tavily on the service's key, so that a user sees what it adds before they make a key of their own | C2 | 2 | ⬜ |
| [21.9](./21.9.md) | Set up a bot from one sentence of the user: the model turns it into a name, topics, queries, what to leave out and a language, which the user sees before the run | C2 | 3 | ⬜ |
| [21.10](./21.10.md) | Make the user's Telegram bot for them by Telegram's managed bots, and connect it to their channel, an old one or one made on the way, in the second guide and wherever a bot gets a channel | C3 | 5 | ⬜ |
| [21.11](./21.11.md) | Show sample posts on the landing page: a real post for each example of a bot, in both languages, with a way to make one like it | C2 | 2 | ⬜ |
| [21.12](./21.12.md) | Remind a user in Telegram who stopped half way in the first setup or in the second guide, once each, with the way to go on and the way to stop | C1 | 1 | ⬜ |
| [21.13](./21.13.md) | Let a bot publish to its user's private chat for good, a personal digest on a schedule, with the user's own key and with no channel and no Telegram bot of their own | C2 | 3 | ⬜ |
| [21.14](./21.14.md) | Let a user set each channel of a bot to live, test or off, so that a test channel stands beside the real one and takes nothing from it | C2 | 3 | ⬜ |
| [21.15](./21.15.md) | Let a user keep a draft of a bot's settings beside the live ones: change it, test it, see what differs, then publish or discard it | C2 | 5 | ⬜ |
| [21.16](./21.16.md) | Guard the test mode: free runs that one person cannot use up for all, and topics that the service's keys and Telegram bot do not serve | C2 | 3 | ⬜ |
| [21.17](./21.17.md) | The owner accepts `0.2.3` on production, with a few people who are not technical and who make their first bot with no help | C1 | 1 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A new user with no key and no channel gets a real post of their bot in a private chat with the service's Telegram bot, from the sign-up on, with
nothing copied from another service; they change the bot and get another post with the same period searched again; they go on to real work by the
second guide, and the bot then runs on its schedule with their own key, to their channel or to their private chat; the limits of the test mode hold for one user and for the whole service; an
admin sees how much of each of the service's own resources is used and left, and the alarm chat is told before one ends.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
