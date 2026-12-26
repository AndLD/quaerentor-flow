[← Phase 26 — More languages](./README.md)

# Phase 26 — More languages — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-25 — the phase is planned
- **Branch:** `docs/plan-0.2.9`
- **Decisions / deviations from the plan:** asked by the owner for the new `0.2.9`: "Add more languages to all project elements (website, admin configurations, bots etc.): French, German and Polish". What the request left open, chosen by the orchestrator of flow 6, and the owner may change any of it: the three come out together, and only when the website and the bots both have them; a browser in one of them opens the website in it; the Ukrainian version of the legal pages counts; the new languages of a text that an admin writes are optional.
- **Next step:** 26.1 in flow 6, step 10d, after the cut of `0.2.8` and at the owner's word.

### 2026-12-26 — the phase is closed (26.7, flow 6, row 40)
- **Done:** 26.1 to 26.7 are merged (#741, #759, #757, #756, 26.5 and 26.6 in the logs of their tasks, #765), for `0.2.9`; French, German and Polish are offered to everyone, on the website and for the bots in the same release. Its cut is the next step of the flow.
- **Exit criteria**, one by one, by what the logs of the tasks name:
  1. *a person chooses French, German or Polish and every page, the documentation, the legal pages, the notices, the emails and the replies of the Telegram bots are in it, nothing cut at 360 px:* the pages of the website, the cabinet and 24 pages of the admin area in each, on the desktop and at 360 px, with no Cyrillic letter and no sideways scroll (`french.spec.ts`, `german.spec.ts`, `polish.spec.ts`), every page with its data at 375 px for each of the six (`phone-width*.spec.ts`), the emails, notices and replies by the unit tests of each language. **Not verified by a person:** nobody read the three translations.
  2. *an admin writes a text of the website in each language, an empty one shows another:* 26.5 (unit tests, the specs of the editors).
  3. *a user makes a bot in each from one sentence to a published post, in that language:* `bot-latin-languages.spec.ts` against the stubs of the model, the search and Telegram. **Not verified:** the real model's posts (the owner runs the command of the log of 26.6 and a person reads them).
  4. *a new language is added later by its files and one line of the list:* `BOT_LANGUAGE` and `PREVIEW_LANGUAGES` stay (empty), with the tests of the hiding.
  5. *the texts in Ukrainian, English and Russian, and the posts of the bots in them, are as they were:* their specs and unit tests passed unchanged, but for the tests that named German or Polish as a language the service does not know.
- **Deferred:** the emails of the codes in AWS (16.7), the owner's reading and the real model's posts (the acceptance, 16.9), the stale shipped text of an optional language in a new legal version (the log of 26.7).
- **Next step:** none in the phase; flow 6 goes on to the cut of `0.2.9` (10e).
