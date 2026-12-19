[← Development plan](../../README.md)

# Phase 3 — News search (26 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Search runs on the schedule that ask the web for news inside their time window, keep only what matches the search criteria, take each story once, and record every run, its success or its errors ([news search: the search run](../../../product/search.md#the-search-run), [news search: search criteria](../../../product/search.md#search-criteria)). It ends with news items in the store; the post is the next phase.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [3.1](./3.1.md) | Write design record 0001: how the criteria become searches, and how the model selects, deduplicates and ranks within the free tiers | C3 | 2 | ✅ |
| [3.2](./3.2.md) | Search the web for news through the Tavily adapter of the `NewsSearcher` port | C2 | 3 | ✅ |
| [3.3](./3.3.md) | Ask the language model through the Gemini adapter of the `LanguageModel` port, with validated structured answers | C2 | 3 | ✅ |
| [3.4](./3.4.md) | Select the news: the scope of Ukraine, the excluding words judged by meaning, one topic and an importance for each item | C3 | 3 | ✅ |
| [3.5](./3.5.md) | Take each story once: deduplicate by link and by event, inside a run and across runs | C3 | 5 | ✅ |
| [3.6](./3.6.md) | Run a search: window, search, select, deduplicate, store the news items and record the run | C2 | 5 | ✅ |
| [3.7](./3.7.md) | Start the search runs on the schedule in Kyiv time, one at a time | C2 | 2 | ✅ |
| [3.8](./3.8.md) | Wire the store, Tavily, Gemini and the scheduled search run into the composition root, with the end-to-end spec of a scheduled run | C2 | 3 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** Design record 0001 is accepted; a scheduled run against the stubs stores the expected news items of a fixture (the excluded, the duplicate and the out-of-scope items left out) and records the run; a failed run is recorded with its error and the next run covers its window.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
