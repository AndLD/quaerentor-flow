[← Development plan](../../README.md)

# Phase 28 — Reading from outside: one door for every request that reads, with a queue, a limit and tries for each source, and fetchers that can run apart; Bing News as a second search with no key; and what sources a bot starts with and takes by itself (35 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-30, after Google News refused some bots with a 429. Today each kind of source limits and repeats its requests in its own way or not at all, and one refusal ends Google News for the run.
This phase builds one system for every request that reads from outside ([record 0015](../../cross-cutting/decisions/0015-reading-from-outside.md)): it begins inside the backend, and its fetching can move to a server of its own, on
the same VM or on another, one or several. The channels of Telegram (phase 23, `0.4.0`) use it and build none of it. Releases ([releases](../../releases.md)), by the owner's split of 2026-12-30: `0.2.15` is the reading itself (28.1 to 28.5 and 28.10), `0.2.16` what bots read (28.6 to 28.9). **Not started before the owner's word.**

**Execution order:** 28.1 first; then 28.2 and 28.4 side by side; then 28.3 and 28.5; then 28.10. In `0.2.16`: 28.6, then 28.7 and 28.8, then 28.9.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [28.1](./28.1.md) | Give every request that reads from outside one door, with a queue and a limit for each source that every process shares, and send Google News through it | C3 | 5 | ✅ |
| [28.2](./28.2.md) | Try a refused or lost request again by one rule, pause the source for every bot after a 429, and leave out one search instead of the whole source | C3 | 3 | ✅ |
| [28.3](./28.3.md) | Send the feeds, Tavily, the users' data requests and the checks of the library through the door, so that nothing reads from outside around it | C2 | 3 | ✅ |
| [28.4](./28.4.md) | Let the fetching run apart as a small server, a fetcher, one or several, on the same VM or another, from a list that is read without a restart; empty on production | C3 | 5 | ✅ |
| [28.5](./28.5.md) | Give the admin area a page of the outside sources: each one's limit to change or switch off, its queue, its refusals and its fetcher | C2 | 3 | ✅ |
| [28.6](./28.6.md) | Let a bot search Bing News too, a source with no key beside Google News, which its user switches on | C2 | 3 | ✅ |
| [28.7](./28.7.md) | Let an admin choose which sources a new bot starts with: Google News, on at first, and Bing News, off at first | C2 | 2 | ✅ |
| [28.8](./28.8.md) | Let a bot's owner, and an admin for the whole service, stop the bots from taking new sources by themselves | C2 | 3 | ⬜ |
| [28.9](./28.9.md) | Let an admin make a starter set of sources for each language, which a new bot in that language gets, empty at first | C2 | 3 | ✅ |
| [28.10](./28.10.md) | Let an admin add a fetching server, say what it reads, pause it and take it away, with no restart and no change of the repository | C3 | 5 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** No request that reads from outside goes around the door; a run that Google News refuses once still gets the rest of its searches; an admin sees each source's queue and refusals, and changes or switches off its limit without a release; the same reads work with the fetching built in, with one fetcher in a container of its own and with two, added by an admin with no restart, each reading all sources or those it is given; production runs with the fetching built in; a bot finds news by Bing News when its user switches it on, and an admin chooses which of the two a new bot starts with, and a starter set of sources for each language; a bot's owner, or an admin for all of them, stops the bots from taking new sources by themselves.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
