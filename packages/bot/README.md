# `packages/bot` — the first version (0.1.x), a frozen reference

This package is the process of the first version, `0.1.x`: the scheduled search runs, the publisher, the retention job and the admin bot of one owner's channel.
It is **frozen** ([record 0002](../../docs/development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md), T3, option 1):

- **Do not change it** and do not import it: nothing new depends on it. A rule that changes is changed in the module that replaced it.
- **It is the reference of the rules that moved.** Each rule was copied with its tests into a module of the service and adapted there; this
  source stays so that the two can be compared.
- **It still runs the owner's channel in production** until production moves to the service
  ([task 16.5](../../docs/development-plan/phases/phase-16-service-hosting/16.5.md)). Until then its tests stay in CI (the jobs
  `packages/bot tests` and `packages/bot end-to-end`, on Node.js 22) and the root `Dockerfile` and the workflow Deploy still build its image. After
  that move its tests leave CI and its image and workflow are removed; the package stays.
- **It is out of the root scripts** (`build`, `typecheck`, `test`, `test:coverage`, `e2e`, `check:boundaries`): run it with `-w packages/bot`,
  for example `npm run test -w packages/bot`.

How to run it and set up its bots: [the guide of the first version](../../docs/operations/first-version.md).

## Where each part went

| Part of `0.1.x`                                                                                                                                 | Replaced by                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| the search stages: the sources, the feeds, the candidates, deduplication, selection, the importance, the outlets                                | [`packages/modules/src/search`](../modules/src/search) (the shared sources and outlets: [`library`](../modules/src/library)) |
| the writing of a post: the prompts, the language rules, the corrections, the post template                                                      | [`packages/modules/src/writing`](../modules/src/writing)                                                                     |
| the publishing: the channels, the posts, the media, the retention and the take-down                                                             | [`packages/modules/src/publishing`](../modules/src/publishing)                                                               |
| the schedule, the time window of a run, the run's flow and its fate                                                                             | [`packages/modules/src/runs`](../modules/src/runs)                                                                           |
| the owner files (`topics.json`, `search-criteria.json`, `post-template.json`, `language-rules.json`, `sources.json`) and the environment values | the configuration of a bot and its versions: [`packages/modules/src/bots`](../modules/src/bots)                              |
| the tokens and keys in the environment file                                                                                                     | [`packages/modules/src/secrets`](../modules/src/secrets) (encrypted, record 0008)                                            |
| the data in MongoDB and the owner files, moved to the service                                                                                   | [`packages/modules/src/migration`](../modules/src/migration) (task 11.8, `npm run migrate:0.1.0`)                            |
| the admin bot                                                                                                                                   | no counterpart: the web application (`apps/web`) and the API (`apps/api`) replace it                                         |
| the process and its scheduler                                                                                                                   | the runner, [`apps/runner`](../../apps/runner)                                                                               |
