[← Development plan](../../README.md)

# Phase 22 — Shared bots: a user gives another user access to a bot of theirs, to see it or to edit it, by an invitation, while the bot, its keys and its costs stay the owner's, or hands the bot over (23 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-19. A bot belongs to one user today, and nobody else can open it. This phase lets its owner invite others as viewers or
editors ([sharing a bot](../../../product/bots.md#sharing-a-bot)), and hand it over to another owner ([handing a bot over](../../../product/bots.md#handing-a-bot-over), asked on 2026-12-21). Its release does not wait for the service's own emails (16.7), by the owner's word of 2026-12-27: until then the owner of a bot sends the link of an invitation themselves (22.3, 22.4). How many people a bot is shared with is one more
limit of the plans that the service has (13.14), so it does not wait for the payments (phase 17). Release: `0.2.11` ([releases](../../releases.md)), moved from `0.3.0` by the owner on 2026-12-27.

Left for later, not planned: teams, and a public link to see a bot.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [22.1](./22.1.md) | Let a bot have guests beside its owner: viewers and editors, one rule of access checked at every endpoint of a bot, and the author of each version of its settings | C3 | 5 | ✅ |
| [22.2](./22.2.md) | Bind a key in a data request to the address it was given for, so that nobody who edits a bot can send the key elsewhere | C2 | 2 | ✅ |
| [22.3](./22.3.md) | Invite a person to a bot by their email, as a viewer or an editor, with an invitation they accept or decline, and that the owner can take back | C2 | 3 | ✅ |
| [22.4](./22.4.md) | Show sharing in the cabinet: the window where the owner shares a bot, the bots shared with a user, and each page of a bot by what its reader may do | C2 | 5 | ✅ |
| [22.5](./22.5.md) | Carry sharing through the rest of the service: the people of a bot by plan, the notifications, the export and the deletion of an account, and the admin area | C2 | 3 | ⬜ |
| [22.6](./22.6.md) | Let the owner of a bot hand it over to another user, who accepts it, with its runs and posts and without any secret | C3 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A user invites a second one as an editor and a third as a viewer by email; the editor changes a topic, runs the bot and sees the post in the
owner's channel, and the runs are counted to the owner; every action that an access does not hold is refused by the API and not only hidden on the page; no
guest can read, move or use elsewhere a key or a token of the bot; access taken away ends at the next request; the versions of the settings name who saved them. An owner hands a bot over and the other user accepts it: it is
theirs with its runs and posts, no token or key of the former owner is left in it, and it runs again once they give their own.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
