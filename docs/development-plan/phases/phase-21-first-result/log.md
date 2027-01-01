[← Phase 21 — The first result](./README.md)

# Phase 21 — The first result — work log

Append-only log of what concerns the whole phase (decisions before the start, pauses, the close of the phase); each task keeps its own log beside its task file. Newest entry at the bottom.

## Entries

### 2026-12-19 — the phase is planned
- **Branch:** `docs/test-mode-plan`
- **Decisions / deviations from the plan:** asked by the owner: a short first setup with a test run on the service's own keys, then a second guide to real work. Two parts differ from the request, for record 0013 to settle: several free keys of Gemini in turn go against Google's terms, so the plan's pick is a paid key with a cap; and nothing has to be cleaned between two test runs, because the preview, which a test run extends, takes no item for good
- **Next step:** the owner answers about the key and picks among the shorter ways of 21.1; then the phase starts in flow 6, step 4b.

### 2026-12-21 — step 4b of flow 6 stopped before 21.4, at its context budget
- **Done:** 21.1 (#481), 21.2 (#482), 21.3 (#483).
- **For 21.4, from what 21.2 and 21.3 left:**
  - Nothing starts a run of the trigger `test` yet; the search and writing stages already give it the service's keys.
  - Both counts of the plan's runs still count a test run: `prisma-run-repository.ts` (`start`) and `prisma-limit-store.ts`. Record 0013 says it is not one of them.
  - A test run must not start without a Gemini key with room (`ServiceKeyPool.hasRoom`); the API has no private key, so that check needs the store and the clock only, apart from the pool.
  - The writing stage writes one post for each destination: a bot with none needs the template of a new channel of its language.
  - The post goes to the chat with the service bot's token of the runner (`SERVICE_BOT_SETTINGS`); a send refused with 403 leaves the chat.
- **Owner, for production:** a bot of BotFather for the service (`SERVICE_TELEGRAM_BOT_NAME`, `SERVICE_TELEGRAM_BOT_TOKEN`) and the service's Gemini keys (`service.sh account service-key add`); 21.3's check by hand waits for them.
- **Next step:** 21.4 (branch from `develop`), then 21.16.

### 2027-01-01 — the phase is closed
- **Exit criteria:** each part was delivered and tested by its task and is on production since `0.2.3`; the last one, the test by colleagues (21.17), is closed by the owner's word and was not made
- **Next step:** none
