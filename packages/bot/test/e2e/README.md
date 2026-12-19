# End-to-end specs

Each spec starts the built process (`node dist/main.js` in `packages/bot`) as in production and drives it from outside
([stack §4](../../../../docs/engineering/stack.md#4-test-tooling)); the flows and their specs are in the
[end-to-end coverage matrix](../../../../docs/engineering/e2e-matrix.md). Run them with `npm run e2e -w packages/bot` (it builds first; Docker must be running).

- **The world.** `useE2eWorld()` (`support/e2e-world.ts`), called at the top of a spec file, starts the stub servers of Telegram, Tavily and
  Gemini (`test/support/stubs/`) and connects the database of the worker in the MongoDB container. `startBot()` starts the process with the
  variables of `.env.example`, pointed at the stubs (`TELEGRAM_API_URL`, `TAVILY_API_URL`, `GEMINI_API_URL`) and at that database
  (`MONGODB_URI`); `changes` replaces variables. The topics file is the shipped one without its fixed items, and the template the shipped
  one with fixed words instead of its generated line, so that only their own specs queue answers for them. After each test the stubs forget their requests, the database is emptied and a process left
  running is killed.
- **Telegram.** The stub records every call of both bots (`calls`, `waitForCall`), serves the updates a spec queues for a bot's token to its long
  polling (`queueUpdate`), answers the sending methods with a message of increasing id, and fails the next call of a method on demand
  (`failNext`).
- **Tavily and Gemini.** Their stubs replay the committed fixtures of `test/fixtures/`; `queueReply` answers the next request of a route with
  another fixture or a failure, and `requestsOf` reads what the process sent.
- **The clock.** `startBot({ clockStart })` seeds the time of the process, and `setClock` moves it: the preloaded `support/controlled-clock.cjs`
  replaces `Date` in the process, so the injected `Clock`, the scheduler and the libraries all read it, while the process itself is unchanged.
  Timers keep the real time: a timer already set is not shortened when the clock jumps, so to reach a scheduled moment a spec seeds or sets the
  clock a few seconds before it and waits.
- **The process.** `BotProcess` keeps the JSON lines it logs (`logs`, `waitForLog`) and its standard error, and `stop()` sends SIGTERM and
  resolves with how it ended.
