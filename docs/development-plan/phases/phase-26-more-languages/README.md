[← Development plan](../../README.md)

# Phase 26 — More languages: the whole service in French, German and Polish, and bots that write in them (34 SP)

**Status:** 🟡 In progress · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Asked by the owner on 2026-12-25, for all the elements of the project: the website, what the admins configure, the bots and the rest. The service speaks Ukrainian, English and Russian today, and a bot writes in the same three. This phase adds
French, German and Polish to both at once, since the website and the bots have one list of languages, and a language that the website offers and a bot refuses must never be live. Russian, added by [I-91](../../issues/archived/I-91.md) and [I-92](../../issues/archived/I-92.md), is the pattern. Release: `0.2.9` ([releases](../../releases.md)).

**Execution order:** 26.1; then 26.2, 26.3, 26.4, 26.5 and 26.6 at once; 26.7 last, since it looks over the whole and makes the languages visible.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [26.1](./26.1.md) | Make the service ready for six languages: one list, everything that names the three by hand found, and the new ones hidden until all their texts are there | C3 | 5 | ✅ |
| [26.2](./26.2.md) | Translate the whole service into French: the website, the cabinet, the admin area, the documentation, the legal pages, the notices and the emails | C2 | 5 | ⬜ |
| [26.3](./26.3.md) | Translate the whole service into German: the website, the cabinet, the admin area, the documentation, the legal pages, the notices and the emails | C2 | 5 | ⬜ |
| [26.4](./26.4.md) | Translate the whole service into Polish: the website, the cabinet, the admin area, the documentation, the legal pages, the notices and the emails | C2 | 5 | ✅ |
| [26.5](./26.5.md) | Let the admins write everything that they configure in six languages: the texts of the website, the questions, the testimonials, the notices, the tags and the legal versions | C2 | 3 | ✅ |
| [26.6](./26.6.md) | Bots that write their posts in French, German and Polish | C3 | 8 | ✅ |
| [26.7](./26.7.md) | Look over the whole service in the three new languages, and offer them to everyone | C2 | 3 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** A person chooses French, German or Polish in the switch of the language, and every page of the website, the cabinet and the admin area, the documentation, the legal pages, the notices, the emails and the replies of the service's Telegram bot are in it, with nothing cut at 360 px; an admin writes a text of the website in each language,
and a language left empty shows another one and never an empty place; a user makes a bot in each of the three languages from one sentence to a published post, and the post, its dates and its headings are in that language; a new language is added later by its files and one line of the list; the texts in Ukrainian, English and Russian, and the posts of the bots in them, are as they were.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
