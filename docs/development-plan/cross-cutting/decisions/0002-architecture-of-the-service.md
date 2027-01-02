[← Design records](./README.md)

# 0002 — The architecture of the service: its modules, the runner and its queues, the fate of `packages/bot`, the layout of the repository

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

Release `0.2.0` turns the one process of `packages/bot` into a service for many users ([the product specification](../../../product/README.md)):
a website with a cabinet and an admin area, an API, and the runs of many users' bots, each with its own schedule, keys, token and
destinations. The owner's draft asks for a Nest.js modular monolith that can be split later, a Next.js website, a queue between the stages of
a run (search, AI, publishing) with exponential retries, and runners that can be grouped by their IP address or proxy. The owner answered the
engineering questions T1–T4 on 2026-12-10 (the answers are quoted in the Decision), and set a rule on 2026-12-11: every outside service is
reached through a port, and its SDK is imported only by its adapter.

What limits the choice:

- **Memory.** Production's VM is an Ampere shape of Oracle's Always Free tier, tried from 3 OCPU and 18 GB down to 2 GB, with two AMD micro VMs
  of 1 GB as the last fallback ([T9, T17](../open-questions.md)); a process per stage would cost memory the small shapes lack. The database is
  managed outside the VM (record 0003, [9.3](../../phases/phase-9-service-design/9.3.md)).
- **One database, two processes.** The API and the runner write the same store: the limit of runs and a run's record are touched by a user's
  click, by a schedule and by a stage at once, so the races must be closed by design, not by luck.
- **The code of 0.1.0.** `packages/bot` runs the owner's channel in production until the service is accepted, and holds rules (the time
  window, the selection, the split, the resend) tested over months.
- **The method.** Clean architecture and DDD inside each module, SOLID, and the boundaries checked by a tool, as `check:boundaries` checks
  them in `packages/bot` ([method §2](../../../../harness/core/method/method.md#2-solid-checklist-apply-per-file)).

## Options

**The modules (T1)**

1. **Layers across the whole backend** (one domain, one application layer): the shape of `packages/bot`; every feature touches every layer,
   and nothing keeps one context from reaching into another's tables.
2. **Modules by bounded context, each with its own layers** (the modular monolith): a module talks to another only through its public port or
   an in-process event; a module can later leave as a service along its seams. Costs a public port per module and a boundaries rule.

**The runner (T2)**

1. **The stages inside the API process:** the least to deploy; a slow search or a burst of runs slows the website, and the runs cannot move
   to another host or address.
2. **One runner deployable,** apart from the API even on one host, with the search, AI and publishing stages as consumers of their queues: one
   process more; the stages scale and retry apart, and a group of runners can run on another host or behind a proxy with no new code.
3. **A service per stage:** three processes more, each with its own runtime memory; it gains nothing at this scale and the small shapes cannot hold it.

**`packages/bot` (T3)**

1. **Kept as a frozen reference:** its rules are copied, with their tests, into the new modules, and adapted there; nothing new depends on it.
2. **Its domain extracted into a shared package** used by both: less copying now, but two consumers to keep green, and the old rules cannot
   change freely while production runs them.

**The layout (T4)**

1. **One repository, npm workspaces,** no build orchestrator until the builds grow slow.
2. **One repository with Nx or Turborepo:** caching and task graphs that a handful of workspaces do not need yet.
3. **A repository per app:** the contracts between the web and the API drift, and one change needs several pull requests.

## Decision

The owner's answers to T1–T4: modules by bounded context (T1, option 2), one runner deployable with the stages as consumers (T2, option 2),
`packages/bot` kept as a frozen reference (T3, option 1), one repository with npm workspaces (T4, option 1). In detail:

### The deployables and the layout

| Workspace | What it is |
| --------- | ---------- |
| `apps/web` | the Next.js website: the public site, the cabinet and the admin area (record 0007, [9.7](../../phases/phase-9-service-design/9.7.md)) |
| `apps/api` | the Nest.js API: the composition root of the modules' HTTP controllers, the live notifications' gateway and the schedules; it serves the website only |
| `apps/runner` | the Nest.js runner, a process without HTTP besides its health check: the composition root of the modules' queue consumers (the stages) |
| `packages/modules` | the backend modules, one folder per bounded context, loaded by the API and by the runner, each process taking the parts it serves |
| `packages/kernel` | the shared kernel: ids, the typed errors and results, the `Clock`, the in-process event bus's port, the logger's port, the configuration's validation |
| `packages/contracts` | the API's request and answer schemas, from which the web's typed client is made, and the payloads of the queues' jobs |
| `packages/bot` | the first version, frozen (below) |

The modules live in one package because both processes load them: the runs module, for one, records a run in the API and moves it in the
runner. A module is still the unit of the boundaries, not the package. Turborepo comes in only when the builds grow slow; the stack adapter
of the harness stays node-ts, with Playwright as the web's end-to-end runner (record 0007).

### The modules (bounded contexts)

| Module | Holds (its tables) | Product |
| ------ | ------------------ | ------- |
| `accounts` | users, profiles, linked sign-in methods, the users' API keys, the waiting list and the sign-up switches | [accounts](../../../product/accounts.md) |
| `account-data` | the deletions of accounts that wait for their erasure, the export of a user's data, the erasure of an account (it reads and erases the tables of the other modules) | [accounts](../../../product/accounts.md#deleting-the-account-and-exporting-the-data) |
| `access` | roles, their permissions, who holds which, the audit log | [administration](../../../product/administration.md#admins-roles-and-permissions) |
| `bots` | a bot, its configuration and its versions, its destinations with their templates and tokens, its fixed items with their data requests, its schedule | [a user's bot](../../../product/bots.md) |
| `runs` | the runs and their state machine, the candidates' records and the breakdown, the limit of runs | [news search](../../../product/search.md#the-search-run), [limits](../../../product/plans-and-limits.md#how-the-limits-are-counted) |
| `search` | the search stage: the sources' adapters, the time window, the users' data requests run under their guards, the domains' block list | [news search](../../../product/search.md), [data requests](../../../product/data-requests.md) |
| `writing` | the AI stage: the selection, the grouping by event, the writing, the language check, the language packs | [publishing](../../../product/publishing.md#writing-the-post) |
| `publishing` | the publishing stage: posts, their deliveries and message ids per destination, the resend, the take-down, the retention | [publishing](../../../product/publishing.md) |
| `library` | the shared sources, outlets, feeds and their tags, the review, the check of the feeds | [the library](../../../product/source-library.md) |
| `plans` | the plans and their limits, a user's plan and the limits an admin raised | [plans and limits](../../../product/plans-and-limits.md) |
| `notifications` | the notifications, their settings, the email log, the alarm chat | [notifications](../../../product/notifications.md) |
| `site` | the website's content, the legal pages' versions and their acceptances, the maintenance mode | [the website](../../../product/website.md) |
| `operations` | the runner groups and the runners' heartbeats, the queues' failed jobs as the admin area sees them | [administration](../../../product/administration.md#the-pages-of-the-admin-area) |

`account-data` is a module of its own because it needs the bots (a deletion pauses them) and the runs, and `accounts` cannot import `bots`, which imports it. Only
`apps/api` composes it (task 12.18).

Later releases add `billing` and `support` (0.3.0) and `referrals` (0.4.1). The dashboard and the analytics of the admin area read the other
modules through their ports and own no table.

**Inside a module** the four layers of `packages/bot` hold, with the same direction of imports: `domain` (entities, value objects, the pure
rules; imports nothing of the project but the kernel), `application` (the use cases and the ports they call), `infrastructure` (the adapters:
the repositories on the store, the outside services), `interfaces` (the HTTP controllers, the queue consumers, the gateway's handlers). The
interfaces and the infrastructure never import each other.

**Between modules:**

- A module exports one public entry (`index.ts`): its application facade, its events and its contracts. Another module imports only that,
  never a folder inside; the apps import only the modules' entries. The boundaries rule holds it, as `check:boundaries` holds the layers.
- A call that needs an answer goes through the other module's facade. A fact another module may react to is an **in-process event** on the
  kernel's bus (a bot paused, a post published), handled after the transaction that raised it commits.
- An event that the other process must act on becomes a **job** of the queue (record 0004, [9.4](../../phases/phase-9-service-design/9.4.md)):
  a notification raised in the runner is pushed to the open pages by the API's gateway this way.
- **One writing module per table.** Only the module that owns a table writes it; another module reads it through the owner's facade, never by
  a query of its own.

### The ports of the outside services

Every outside service is behind a port of the application layer of the module that uses it, and its SDK is imported only by its adapter (the
owner's rule; the lint rule that holds it is [10.9](../../phases/phase-10-service-foundation/10.9.md)):

| Port | Module | Adapter of 0.2.0 |
| ---- | ------ | ---------------- |
| `WebSearch` | search | Tavily |
| `FeedReader` | search, library | RSS and Atom over HTTP, Google News' feed |
| `GuardedFetcher` | search | the users' data requests, under their guards |
| `LanguageModel` | writing, library | Gemini |
| `NetworkPublisher` | publishing | Telegram |
| `AlarmChannel` | notifications | the alarm chat in Telegram |
| `EmailSender` | notifications, accounts | Amazon SES (record 0005) |
| `IdentityProvider` | accounts | Amazon Cognito (record 0005) |
| `JobQueue` | kernel, every stage | BullMQ (record 0004) |
| `FileStorage` | accounts, site | Oracle's Object Storage through its S3 interface (record 0006) |
| `SecretCipher` | accounts, bots | the hybrid post-quantum scheme (record 0008) |
| `ErrorReporter` | kernel | Sentry's EU region, from 0.3.1 (task 18.7): `modules/errors` for the API and the runner, `apps/web/src/lib/errors` for the website |
| `PaymentGateway` | billing | Paddle, from 0.3.0 |

A run calls the outside services with its user's keys and token, which only the runner decrypts (record 0008).

### The runner and its queues

- The API **starts** a run: a schedule's tick, a user's "run now" or a preview. The runner **moves** it, as three consumers of their queues:
  `search`, then `writing`, then `publishing`. Each stage, when it ends, records its result and enqueues the next stage's job.
- The retention's pass and the check of the feeds are jobs of the runner too; the API stays light, so that a burst of runs never slows the website.
- **Retries.** A stage that fails for a passing reason (a timeout, an overload, a limit of requests) is retried with an exponential backoff, a
  number of times per stage; one that still fails, or fails for a lasting reason (a key refused, a token lost), ends in the **dead letters**
  (the failed jobs that the admins retry or delete, `queues.manage`) and fails its run with the reason. The language model's later tries of
  0.1.0 (10 and 15 minutes) become the writing stage's backoff.
- **Runner groups.** Every bot belongs to a runner group, `default` unless an admin (`runners.manage`) sets another. The group is the prefix
  of its queues (`<group>.search`, `<group>.writing`, `<group>.publishing`); a runner is started with its group's name and consumes only its
  group's queues. A second runner on another host, address or proxy is a new process with a group name, and no code. Each runner writes a
  heartbeat, from which the admin area shows its health and the service warns of a group with no runner ([11.7](../../phases/phase-11-bots-on-the-service/11.7.md)).
- One runner process holds all three stages; a stage's concurrency is its setting. A service per stage stays possible later, along the queues.

### The rules against races

The API and the runners share one database; these rules close the races of a run (the owner's answer to T2):

1. **The limit and the run in one transaction.** Starting a run checks the user's runs of the rolling 24 hours and records the new run in one
   transaction that locks the rows it counts against: the **user's** row (the limit counts all of a user's bots together), then the bot's row
   (one run of a bot at a time), always in that order. The job that starts a bot's run has a **fixed id per bot**, so a second start while one
   waits is dropped by the queue; the transaction stays the guard.
2. **A run is a state machine** (`queued`, `searching`, `writing`, `publishing`, then `published`, `rejected`, `not delivered`, `failed` or
   `cleared`; a preview ends `previewed` after its writing), moved only by a **conditional update** (`… where state = <expected>`); an update that changes no row means that another
   worker moved the run, and the job stops without harm.
3. **Publishing is idempotent.** Each delivery of a post to a destination stores every message id as soon as the network gives it; a retried
   job sends only the messages that have none. A message that got no answer in time is not sent again (the rule of 0.1.0).
4. **A snapshot at the start.** Every save of a bot's configuration makes a new **version**, saved only against the version the editor read
   (a stale save is refused, so two tabs never overwrite each other); a run records the version it started with, and its stages read that
   version, whatever is saved meanwhile.
5. **One writing module per table** (above).
6. **No transaction across an outside call.** A stage reads what it needs, calls the outside service with no transaction open, then writes its
   result in a short transaction with a conditional update.
7. **The pooled connection.** Every process connects through the database's pooler; the migrations use the direct connection (record 0003).
8. **Expand, then contract.** The API and the runner are deployed apart, so a migration only adds (a column, a table, a nullable field) in one
   release; the code moves to it; the old shape is dropped in a later release.

### `packages/bot`

Kept in the repository as a frozen reference, out of the service's deployment and out of the root's scripts once production moves
([11.9](../../phases/phase-11-bots-on-the-service/11.9.md)). Its rules are copied with their tests into the modules (`runs`, `search`, `writing`,
`publishing`) and adapted there; nothing new imports it. Its tests stay in CI until production moves to the service (16.5), then leave CI; the
package stays. It keeps running the owner's channel until then.

## Consequences

- **Easier:** a module can be read, tested and later split along its facade and its queues; a new runner group, a new outside service or a
  new network is an adapter or a process, not a change of the modules; the races of a run are closed by the store, not by timing.
- **Harder:** a public facade per module and a boundaries rule to keep; a read across modules goes through a facade instead of a join, which
  the dashboard's counts must live with (read models are added only when a page is slow); the copied rules of 0.1.0 and their tests are
  two copies until `packages/bot` leaves CI.
- **The lock on the user's row** is wider than the owner's answer to T2, which named the bot's row: the limit is counted over all of a user's
  bots ([plans and limits](../../../product/plans-and-limits.md#how-the-limits-are-counted)), so two bots of one user starting at once would both
  pass a lock on the bot's row alone. The lock is held only for the count and the insert.
- **Done by:** the workspaces and the boundaries ([10.1](../../phases/phase-10-service-foundation/10.1.md)), the ports' lint rule
  ([10.9](../../phases/phase-10-service-foundation/10.9.md)), the bots and their versions ([11.1](../../phases/phase-11-bots-on-the-service/11.1.md)),
  the runs and their limit ([11.3](../../phases/phase-11-bots-on-the-service/11.3.md)), the stages ([11.4](../../phases/phase-11-bots-on-the-service/11.4.md)–[11.6](../../phases/phase-11-bots-on-the-service/11.6.md)),
  the runner groups ([11.7](../../phases/phase-11-bots-on-the-service/11.7.md)), the frozen package ([11.9](../../phases/phase-11-bots-on-the-service/11.9.md)).
- The [stack file](../../../engineering/stack.md#2-architecture-and-layering) holds the layering and the diagram.

## Cited by

[9.3](../../phases/phase-9-service-design/9.3.md)–[9.8](../../phases/phase-9-service-design/9.8.md), the tasks of phases 10 and 11 above, and the [stack file](../../../engineering/stack.md#2-architecture-and-layering).
