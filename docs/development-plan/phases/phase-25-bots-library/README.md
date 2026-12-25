[← Development plan](../../README.md)

# Phase 25 — The bots library: a user publishes a bot with a public profile, everyone can find it, read how it is set and see its last posts, and any user can copy it to their own account (41 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-24. A bot is seen by its user alone today. This phase lets a user show one to everyone, so that a new user finds a bot that works and copies it instead of starting from nothing, and so that
the landing page shows real bots in place of the samples written by hand. It is another thing than the library of sources, and than sharing a bot with a person (phase 22). Release: `0.2.8` ([releases](../../releases.md)).

**Execution order:** 25.1; then 25.2, 25.3 and 25.4 at once; then 25.5, 25.6 and 25.7; then 25.8 and 25.10; 25.9 last, since it looks over the whole phase.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [25.1](./25.1.md) | Specify the bots library and keep a bot's public profile: what is shown of a bot and what never is, with its data and its rules | C3 | 5 | ✅ |
| [25.2](./25.2.md) | Edit in the cabinet a bot's tags, its switch of the bots library and its public profile with an image and a cover | C2 | 5 | ✅ |
| [25.3](./25.3.md) | Show the bots library: a public page with a search, filters and the bots as a grid of cards, the promoted ones first | C2 | 5 | ✅ |
| [25.4](./25.4.md) | Show the public page of a bot: its image and cover, its settings without anything private, and its last few runs | C2 | 5 | ✅ |
| [25.5](./25.5.md) | Let signed-in users like a public bot, once each, and count the likes | C2 | 2 | ✅ |
| [25.6](./25.6.md) | Let any user copy a public bot to their own account, and count the copies and the people who made them | C2 | 3 | ✅ |
| [25.7](./25.7.md) | Give the admins the bots library: its statistics, blocking a bot, promoting it, marking it for the landing page, and taking the right to publish from a user | C2 | 5 | ✅ |
| [25.8](./25.8.md) | Show real bots on the landing page, before the samples written by hand, which an admin can hide | C2 | 3 | 🟡 |
| [25.9](./25.9.md) | Carry the bots library through the rest of the service: the legal pages, the export and the deletion of an account, the documentation and the notifications | C2 | 3 | ⬜ |
| [25.10](./25.10.md) | Let the admins review a bot before it appears in the bots library, by rules for unpaid users, paid users and users with given tags, all off by default | C2 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A user gives a bot tags, a description, an image and a cover, and publishes it; a visitor without an account finds it by a word and by a tag and reads its settings and its last posts, and nothing of its keys or channels is
in any answer of the service; its author is named, unless it was published anonymously, when only the admins see who it is; another user likes it and copies it, and the copy runs after they give their own key and channel; an admin sees both counts of the copies, promotes the bot, puts it on the landing page, then blocks it, and it is gone from all
three places at once; a user whose right to publish was taken away cannot publish; where the review is on for a user, by their plan or their tags, a bot of theirs is public only after an admin approved it.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
