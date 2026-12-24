[← Development plan](../../README.md)

# Phase 13 — Admin area: roles from a catalog of permissions, users and their limits, every bot, run and post, the sources, outlets and feeds with the library's review, the sign-up, data requests, queues and runners, a dashboard and an audit log (68 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

What the admin bot does for the owner, and more, in the web app for the admins of the service, each allowed by a role. The pages are the
product specification's answer to Q19 and the permissions its answer to Q20. Where the admin bot of 0.1.0 goes is Q16. Releases: `0.2.0` (13.1 to 13.4, 13.9, 13.15), `0.2.1` (13.5, 13.7, 13.8), `0.2.4` (13.17 to 13.19), `0.2.5` (13.16), `0.2.6` (the rest) ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [13.1](./13.1.md) | Add role-based access to the API by record 0005: the static catalog of permissions, roles made from it at run time, roles given to admins, a guard per endpoint, and the first super-admin | C3 | 5 | ✅ |
| [13.2](./13.2.md) | Build the shell of the admin area: its sign-in by record 0005, the navigation shown by permissions, and the pages of roles and admins | C2 | 3 | ✅ |
| [13.3](./13.3.md) | Manage the users: the list with search, a user's page with their bots and usage, block and unblock, and raise their limits | C2 | 3 | ✅ |
| [13.4](./13.4.md) | See and control every bot and run: pause, resume and run any bot, the runs with their breakdown and stages, and clear a run | C2 | 5 | ✅ |
| [13.5](./13.5.md) | See and control every post: the recent posts of all bots, the take-down, the resend, and the statistics per channel and period | C2 | 3 | ✅ |
| [13.6](./13.6.md) | Administer the search: the sources switched on and off, the outlets the runs find, and the feeds listed, searched, added and removed | C2 | 5 | ✅ |
| [13.7](./13.7.md) | Build the dashboard: the health of every service, the runs of today and their failures, the queues and their dead letters, and the use of the free tiers | C2 | 3 | ✅ |
| [13.8](./13.8.md) | Keep an audit log of the admins' actions, read on its own page by permission | C2 | 3 | ✅ |
| [13.9](./13.9.md) | Manage the sign-up in the admin area: the switches of the sign-up, the waiting list and the cap, and the waiting list approved person by person, even past the cap | C2 | 3 | ✅ |
| [13.10](./13.10.md) | Watch users' data requests in the admin area: the outside domains called and their failures, and the global block list of domains | C2 | 3 | ✅ |
| [13.11](./13.11.md) | Act on a user's security and deletion in the admin area: sign the user out everywhere, reset their multi-factor, and see the pending deletions to erase now or cancel | C2 | 3 | ✅ |
| [13.12](./13.12.md) | Handle the queues and the runner groups in the admin area: retry or delete a failed job, and see which runner takes which bots and their health | C2 | 3 | ✅ |
| [13.13](./13.13.md) | Review the source library in the admin area: approve users' sources for suggestions, edit sources, feeds and tags, and see the dead feeds | C2 | 3 | ✅ |
| [13.14](./13.14.md) | Edit the default schedule and limits of the service in the admin area | C2 | 2 | ✅ |
| [13.15](./13.15.md) | Say why the admin area is closed and what opens it, and mark the admins without an authenticator app | C2 | 1 | ✅ |
| [13.16](./13.16.md) | Let in the next people of the waiting list by a number that the admin types, those who have waited longest first | C1 | 1 | ✅ |
| [13.17](./13.17.md) | Keep the use of resources for 30 days and show it on the dashboard as charts that refresh every 10 seconds | C2 | 5 | ✅ |
| [13.18](./13.18.md) | Let an admin set any limit of a user to unlimited | C2 | 3 | ✅ |
| [13.19](./13.19.md) | Let the admins keep presets of limits and apply one to a user | C2 | 3 | ✅ |
| [13.20](./13.20.md) | Let the admins put tags on users: each tag with a title and one of about twenty colours, several on a user, to find and filter users by | C2 | 3 | ⬜ |
| [13.21](./13.21.md) | Let an admin choose for a user whether their bots work on the user's own keys or on the service's | C3 | 5 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A super-admin creates a role from permissions and gives it to another admin, who sees only the pages it allows (end-to-end specs per
permission); an admin raises a user's limits, pauses any bot, clears a run, takes a post down and switches a source off; every such action is in
the audit log with who, when and what; the dashboard shows the runs of today, the failures, the dead letters and the use of the free tiers, now and over the last 30 days; an admin applies a preset of limits to a user and sets a limit to unlimited.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
