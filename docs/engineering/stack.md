[← README](../../README.md)

# Stack

The tools of this project and how its code is laid out. The adapters of the framework fill the roles of the method; this file says what the
project adds to them. Keep each section short, and link the documents that hold the details.

## 1. Tech stack and test tooling

The stack adapters of the profile: node-ts (TypeScript on Node: npm workspaces, Jest with Istanbul coverage, ESLint, Prettier, tsc, Cypress).

The service's web app adds Next.js (App Router) with shadcn/ui on Tailwind CSS, next-intl for Ukrainian, English, Russian, French, German and Polish (a language added later is hidden until its texts are written: `PREVIEW_LANGUAGES`, empty since phase 26), a client generated from the API's OpenAPI document, Socket.IO for the live notifications, and Playwright for its end-to-end specs ([record 0007](../development-plan/cross-cutting/decisions/0007-the-web-application.md)).

The project adds these services, chosen so that the first version costs nothing to run
([product versions](../product/README.md#versions-of-the-product)):

| Need | Service | Notes |
| ---- | ------- | ----- |
| Web search for news | Tavily Search API | free tier; the search run's time window maps to its date filters |
| Language model (selection, writing the post in Ukrainian, spelling) | Google Gemini API | a model of the free tier; the model name is configuration, not code |
| Store (news items, posts, their ids on each network, runs) | MongoDB, hosted remotely | the connection string comes from the environment; a replica set, as Atlas is, because clearing a run is a transaction |
| Store of the service | PostgreSQL on Neon (Frankfurt), with Prisma; development on a branch of the project, containers on the owner's machine and in the tests ([record 0003](../development-plan/cross-cutting/decisions/0003-the-store.md)) |
| Publishing and the admin bot | Telegram Bot API | two bots: the publisher and the admin bot. The media of a post is its own message (a photo or a video with no caption) sent before the digest text, because Telegram caps a caption at 1024 characters; the text message holds up to 4096, enough for a usual digest of 30 short lines, and a longer one is split between items. Every message id is stored. To delete a channel post older than 48 hours, the publisher must be a channel admin with the right to delete messages |
| Identity and email of the service | Amazon Cognito, one user pool per environment with the service's own pages and Google; Amazon SES as the sender ([record 0005](../development-plan/cross-cutting/decisions/0005-identity-and-access.md)) |
| Hosting | Oracle Cloud Always Free VM | one always-on process in a container run by rootless Podman, Docker the alternative ([deployment guide](../operations/deployment.md)) (the schedule, the retention job and the admin bot); the bots use long polling, so no public address is needed |
| Hosting of the service | production on one Lightsail machine of AWS since 2026-12-30 ([16.12](../development-plan/phases/phase-16-service-hosting/16.12.md)), planned as an Ampere VM of Oracle's free tier per environment, with Caddy (Let's Encrypt), the web app, the API, the runner and Redis 8 under rootless Podman (Docker the alternative), two AMD micro VMs per environment as the fallback; files in Oracle's Object Storage; the cloud resources by Terraform ([record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md)) |

The search criteria, the template, the schedule, the channels and the retention period are files or environment values, never constants in code.

The environments are `development` (the process on the owner's machine) and `production` (the process on the VM). Each keeps its values in
the git-ignored file `.env.<environment>` at the root: `.env.development` is read by `npm run start:development`, `.env.production` is copied to
the VM and into the GitHub environment `production` ([deployment guide](../operations/deployment.md#5-the-environment-file)); they replace the
old `.env`. `.env.example` stays the one list of the names. The two share the Telegram bots for now, so only one runs at a time; each has its own
database (`news-bot` and `news-bot_prod`).

Libraries of the application (each behind a port of the application layer, so it can be replaced):

| Need | Library |
| ---- | ------- |
| Telegram Bot API, both bots | grammY; its `apiRoot` points the tests at a stub server |
| Store | the official MongoDB driver |
| Language model | the Google Gen AI SDK, with structured (JSON) output |
| Validation of the environment, the owner-edited files and every answer of an external service | zod |
| The identity provider's calls and its tokens | the AWS SDK's Cognito client and aws-jwt-verify, behind `IdentityProvider`, `OwnIdentity` and `AccessTokenVerifier` |
| The QR code of an authenticator app, in the browser | uqr (no dependencies), in `apps/web/src/components/security/qr-code.tsx` |
| The users' files, such as their avatars | the AWS SDK's S3 client, behind `FileStorage` (Oracle's Object Storage through its S3-compatible interface, [record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md)) |
| A value of a page by a selector, in a user's data request (11.10) | node-html-parser, behind `PageReader` |
| Users' tokens and keys at rest | Node.js's `crypto` (24.7 or later): X25519 + ML-KEM-768 wrap a fresh AES-256-GCM key, behind `SecretCipher`; only the runners decrypt ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md)) |
| Schedule | croner, with the time zone `Europe/Kyiv` |
| Queue of the service's runs and schedules | BullMQ on Redis 8 (the open-source release, AGPLv3, its official image unmodified), behind the `JobQueue` port ([record 0004](../development-plan/cross-cutting/decisions/0004-the-queue.md)) |
| Logger | pino (structured JSON lines to standard output) |

## 2. Architecture and layering

### 2.1 The service

The service for many users is a modular monolith by [record 0002](../development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md):
npm workspaces `apps/web` (Next.js), `apps/api` (Nest.js), `apps/runner` (Nest.js, the stages as queue consumers), `packages/modules` (the
backend modules, loaded by both processes), `packages/kernel` and `packages/contracts`.

```mermaid
flowchart LR
  web["apps/web<br/>public site, cabinet, admin area"] -- "typed client (packages/contracts)" --> api["apps/api<br/>HTTP, live notifications, schedules"]
  api -- "start a run (JobQueue)" --> q[("queues per runner group<br/>search · writing · publishing")]
  q --> runner["apps/runner<br/>search → writing → publishing"]
  runner -- "next stage, notifications" --> q
  api --> db[("PostgreSQL")]
  runner --> db
  runner -- "ports" --> out["Tavily, feeds, data requests,<br/>Gemini, Telegram"]
  api -- "ports" --> idp["Cognito, SES, object storage"]
```

- **Modules by bounded context:** `accounts`, `account-data`, `access`, `bot-access` (what a person is to a bot, and what a route of a bot needs), `bots`, `bots-library`, `bot-images`, `runs`, `search`, `writing`, `publishing`, `library`, `plans`, `notifications`,
  `site`, `operations`, `billing` (the catalog of the plans and their prices, and the port `PaymentGateway`, since 17.2); `support` and `referrals` come later. Each module has the four layers below (`domain`, `application`,
  `infrastructure`, `interfaces`) with the same direction of imports, and exports one public entry (its facade, events and contracts).
- A module imports another only through that entry; the apps import only the modules' entries; the kernel is imported by all. A fact another
  module reacts to is an in-process event; one the other process acts on is a job of the queue.
- **One writing module per table**; no transaction held across a call to an outside service; a run is a state machine moved by conditional
  updates; the limit is checked and the run recorded in one transaction that locks the user's and the bot's rows (record 0002).
- **Every outside service is behind a port** of the application layer, and its SDK is imported only by its adapter: `WebSearch`,
  `FeedReader`, `GuardedFetcher`, `LanguageModel`, `NetworkPublisher`, `AlarmChannel`, `EmailSender`, `IdentityProvider`, `JobQueue`,
  `FileStorage`, `SecretCipher`, `ErrorReporter`, `PaymentGateway` (the table of record 0002 names the module and the adapter of each). `ErrorReporter` reports only errors, with the correlation id, the version and the part and nothing of a person: the adapter (`@sentry/node` and `@sentry/browser`, v11) is built from a client of its own with no integration and every category of `dataCollection` named off, and rebuilds each event from an allow-list before it leaves (`reducedEvent` of the kernel); a new SDK option that collects more is therefore never sent.
  The catalog with each port's SDKs and the folders of its adapter is `eslint/ports.mjs`; the lint rule
  `local/outside-sdk-only-in-its-adapter` refuses an import of one anywhere else, and an SDK of a provider that no port names everywhere.
  `local/no-insensitive-equals` refuses Prisma's `equals` with `mode: 'insensitive'`, a pattern to PostgreSQL: an account is found by its exact email
  (`userIdsOfEmail` of `packages/modules/src/database`).

The boundaries are checked by the project's `check:boundaries` command: each module's layers, a module reached only through its entry
(`@quaerentor/modules/<module>`), and nothing of the service importing `packages/bot` (`dependency-cruiser.service.cjs`). The service's
workspaces are native ES modules on Node.js 24 LTS; their Jest configuration is `jest.service.mjs`, their TypeScript base
`tsconfig.service.json`. A sibling workspace resolves to its sources in the typecheck and the tests (the export condition
`@quaerentor/source`) and to its build at run time, so `npm run build` follows the order of the root's `workspaces`.

**The store** ([record 0003](../development-plan/cross-cutting/decisions/0003-the-store.md)): PostgreSQL with Prisma. The schema is one
file per module in `packages/modules/prisma/schema/` (`base.prisma` holds the generator), its migrations in `packages/modules/prisma/migrations/`;
the client is generated at install and build into the git-ignored `src/generated/`, and only repositories (`infrastructure`) and
`src/database/` import it. A new table: its model in the module's file, a migration written by `prisma migrate diff` (`--from-migrations`, a
direct database URL in `DIRECT_DATABASE_URL`) and reviewed as SQL, its name in `REQUIRED_MIGRATION`, a repository behind a port of the
module, and an integration test against the container. Migrations only add; a later release drops the old shape. The API applies them at its
start; the runner refuses a schema older than it needs.

**The move of 0.1.0** (task 11.8): `packages/modules/src/migration/` (a use case over a `MigrationStore` port, the reader of an export of 0.1.0 and its Prisma store) and its process entry `apps/api/src/migrate-legacy.ts`, run as `npm run migrate:0.1.0 -- --from <export> --owner <user id> [--apply]`. It reads files (the owner files, the environment file and the `mongoexport` of each collection), not MongoDB, so no driver of it is imported; it is a dry run without `--apply`, adds only the rows that are absent, and encrypts tokens through the cipher of the secrets. How the owner runs it is [deployment §10](../operations/deployment.md#10-moving-the-data-of-010-into-the-service).

**The sign-in** ([record 0005](../development-plan/cross-cutting/decisions/0005-identity-and-access.md)): the `accounts` module. The browser holds a
random secret in the cookie `session`; the store holds its digest and Cognito's tokens, encrypted with a key of the API
(`SymmetricSecretCipher`). The guard `SignedIn` finds the session, checks its access token against the pool's published keys
(`AccessTokenVerifier`), refreshes an expired one, and gives the handler `@CurrentUser()`. Cognito is behind `IdentityProvider`; the calls are proved by
the client's secret, so the API has no key of AWS. A user's record is made at their first sign-in, found again by the provider's id (`subject`).
A sign-in that needs the code of an authenticator app waits in the cookie `pending_sign_in`, sealed by the same cipher, and goes on at `POST /session/second-factor`. `AccountSecurity` holds the ways to sign in; a password added to a Google account changes `subject` in `PrismaUserRepository.ensure`, the only place that finds a record by its email.
**The data of an account** (task 12.18): the `account-data` module (it needs `bots`, which `accounts` cannot import) makes the export of a user's data at once, as a file, and keeps a deletion for 30 days; the API's hourly job of the queue `account-erasure` then deletes the person's user at the pool, with the refresh token the deletion kept, the avatar's file and the rows, which the runner could not do (it has neither the sessions' key nor the bucket).
A signed-in person's own calls to the pool (a new email and its code, the password, the language of the emails) are behind `OwnIdentity` and made with the session's access token, which `Sessions.accessTokenOf` gives to the use case and no one else. The tests run against a stub of the pool, `packages/modules/test/support/accounts/cognito-stub.ts`. The pool itself is code in
`deploy/terraform/identity`, for Terraform and OpenTofu ([guide](../operations/identity.md)); its test files run over mock providers in CI. The servers, the network and the bucket of the files in Oracle are `deploy/terraform/hosting`, made the same way ([guide](../operations/hosting.md)).

**The files** ([record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md#files-t16)): the users' avatars are behind the `FileStorage` port of `accounts`, with `S3FileStorage` (the only importer of the AWS SDK's S3 client, path-style and with the checksums only where required, because Oracle's Object Storage is S3-compatible and not AWS) and `NoFileStorage` when `FILES_*` is not set. The store keeps the object's key (`avatars/<id>.jpg`), never an address; the API serves `/api/files/avatars/<id>.jpg` itself, with no sign-in, under long cache headers. The pictures of a bot's public profile (task 25.2) are in the same storage, under `bot-images/<id>.jpg`, kept by the small `bot-images` module (`BotImages`: checked as an avatar is, a new key each time, the file replaced or removed deleted at once), which both `bots` (it deletes the pictures with a bot) and `bots-library` import, so that neither imports the other; the erasure of an account deletes the pictures of all its bots with the avatar. `FileStorage.keeps` tells a page, before any picture is sent, whether the service keeps files at all. The tests run against a stub of the bucket, `packages/modules/test/support/accounts/s3-stub.ts`, which `apps/api/test/e2e/support/backend.mjs` runs beside the stub of the pool.

**The bots library** (task 25.1): the `bots-library` module keeps a bot's public profile (`bot_profiles`), the likes and the copies (`bot_likes`, `bot_copies`) and the one rule of when a bot is public, which `isPublic` states in code and `publicBotWhere` states as the filter of the store, held together by an integration test over every combination of its facts. The public view is built in one place, `publicBotOf`, field by field from a list of what may be shown, and an open route answers nothing else; the sources it shows come from the library module's `PublicSources`, the ones the library suggests to every bot. The counts of likes and copies have one reader, `LibraryCounts`. The tags of a bot are in its configuration and are mirrored, in lower case, in `bots.tag_keys`, which the saves of the bots module keep.

**The queue** ([record 0004](../development-plan/cross-cutting/decisions/0004-the-queue.md)): the `JobQueue` port of `packages/kernel`, with
`BullMqJobQueue` (the only importer of BullMQ and ioredis) and `InMemoryJobQueue` for unit tests, both of `packages/modules/src/queue/`. A
handler is idempotent; only a `PassingFailure` is tried again, with an exponential backoff; any other error ends in the dead letters at once.
A group's queue of a stage is `stageQueueName(stage, group)`.

**The turns of the outside sources** ([record 0015](../development-plan/cross-cutting/decisions/0015-reading-from-outside.md)): the `Turns` port of
`packages/kernel`, with `RedisTurns` (one Lua step for each ask, on the queue's Redis, so the API and every runner share the lines and the limits) and
`InMemoryTurns` (the tests, and a process whose Redis is away) in `packages/modules/src/queue/`. The door itself, `OutsideDoor`, is of the search module
(`application/outside-door.ts`): it reads the limits of a source (the defaults of the code and the table `outside_source_limits`, read whole every 5
seconds), asks the turns only for a source that has a limit, and sends the request through an `OutsideTransport` (built in: `DataRequests` with its guards).
The runner's `REDIS_URL` reaches it by the `REDIS_URL` token; a process with none keeps its turns in memory. Since 28.3 `OutsideDoorModule` (global, the one door of a process, API and
runner) holds it, and `DataRequestsModule` the guarded request that the door wraps: a consumer asks `OUTSIDE_REQUESTS` (`OutsideRequests`: the guarded request's `fetch` read through the door, each
address at the source of its host) and never `DATA_REQUESTS`, which only the door's built-in transport uses; Tavily's key pool sends through the door by the `OUTSIDE_SENDS` token. The lint rule
`door/reads-from-outside-through-the-door` (`eslint/outside-door-rule.mjs`) refuses a request written around the door, except in the files that `eslint/outside-door.mjs` lists with a reason.

**The fetching servers** (28.4): the transport behind the door is chosen when a request's turn comes by `FetchingChoice`, from the list in the tables `outside_fetchers` and
`outside_fetching_rules` (one record with one version, read whole every 5 seconds) and what each server reads; a server that is paused, has no rule, or did not answer a moment
ago is left out. A fetching server is `FetcherServer` of the search module, started by `apps/runner/src/fetcher-main.ts` from the runner's image: one step of a guarded request in,
the site's answer out, behind a secret, with no store, queue or key (`dependency-cruiser.service.cjs` and `tools/fetcher/closure.test.mjs` keep them out). The runner reaches it by
`RemoteGuardedFetcher`, which the main server's own `DataRequests` goes on above; the API holds no key of the secrets and reads built in. The guide is
[service-deployment §9](../operations/service-deployment.md#9-the-fetching-servers).

**Settings, logs and checks.** Each deployable checks its environment with a zod schema at its start (`readEnvironment` of the kernel; the
web app's in its instrumentation), naming a wrong variable and never its value. The logger is `createLogger` of `packages/modules/src/logging/`
(pino, the `Logger` port of the kernel): every line carries the ids of `runInContext` and is cleaned of secrets. The API gives each request a
correlation id (`x-request-id`), which the queue carries into the handler of a job. `/health` says a process runs; `/ready` (under `/api` for
the API) that it can serve, without querying the database, which scales to zero; the compose file asks `/ready`.

**The containers** ([record 0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md)): `deploy/service/Dockerfile`
has a target per deployable (Node.js 24; Next.js' standalone server for the web app); `deploy/service/compose.yaml` runs them with
PostgreSQL, Redis and Caddy on a developer's machine, with a health check and a memory limit for each, the environment files
`apps/<name>/.env` optional. A test of the project's `test:deploy` command reads the file as the runtimes do.

**The contract of the API** ([record 0007](../development-plan/cross-cutting/decisions/0007-the-web-application.md#the-apis-contract)):
a route is an entry of `API_ROUTES` in `packages/contracts` with the zod schemas of its body and answer. The API validates a body with
`ZodValidationPipe`, answers every error in the shape of `apiErrorSchema`, and publishes its OpenAPI document at `/api/openapi.json`. The web
calls it with `createApiClient`, whose types `npm run generate:api-client` writes from the same document; the file is not kept in Git: the web's typecheck, lint and build write it first, so that no two branches can conflict on it (I-175), and a test of the API fails when the document it publishes is not the one the client is made from.

### 2.2 `packages/bot`, the first version

Kept as the frozen reference of record 0002, and running production until the service replaces it: one npm workspace, `packages/bot`, one process that runs the search runs on the schedule, publishes their posts, deletes expired posts and
answers the admin bot. Its source is in four layers, and an import goes only downward in this list; the project's `check:boundaries` command
(dependency-cruiser) holds the direction.

| Layer | Folder | Holds | May import |
| ----- | ------ | ----- | ---------- |
| Interfaces | `src/interfaces/` | the admin bot's command handlers and the scheduled jobs: they turn an update or a tick into a call of a use case | application, domain |
| Infrastructure | `src/infrastructure/` | the adapters of the ports: Tavily, Gemini, MongoDB repositories, the Telegram publisher, the file loaders of the owner-edited files, the configuration, the logger | application, domain |
| Application | `src/application/` | the use cases (search run, compose and publish a post, delete a post, statistics) and the ports they call (`NewsSearcher`, `LanguageModel`, `Publisher`, the repositories, `Clock`) | domain |
| Domain | `src/domain/` | the entities and the pure rules: the time window, the topic grouping, the news limit, the message split, the retention due date, the typed constants | nothing of the project |

`src/main.ts` is the composition root: it reads the configuration, builds the adapters, injects them into the use cases and starts the jobs and
the admin bot; it is the only file that knows every layer. Interfaces and infrastructure never import each other.

## 3. Conventions

- **Naming.** The code names of the [glossary](../product/glossary.md) (`Item`, `Post`, `SearchRun`, `postId`, …); files in kebab case,
  one exported concept per file; a port is an interface named for its role (`ItemSearcher`), its adapter after the service (`TavilySearcher`).
- **Typed constants.** Every state and kind is a `const` object with its union type (`PostState.Published`, `RunOutcome.Failed`); no string
  literal decides a branch. The topics come from the owner's topic file, so they are data, not constants.
- **Boundaries are validated.** The environment, the owner-edited files and every answer of Tavily, Gemini and Telegram are parsed by a zod
  schema at the adapter; the layers inside receive typed values only. Exported functions declare their return types.
- **Errors.** An adapter turns a failure of its service into a typed error of the application (`SearchFailed`, `PublishFailed`, with the
  cause); a use case records it on the search run or the post and never throws past the job that called it, so one failed run never stops the
  process. Retries with backoff are the adapter's, for transient failures only: a timeout, a rate limit and a transient error of the server
  (HTTP 408, 429, 500, 502, 503, 504; `isTransientStatus`); any other failure fails at once.
- **Logging.** The pino logger, injected; every line carries the run id or the post id it concerns. Never log a token, a key or a connection
  string; the logger also cleans every line, and the stored errors and the admin chat's messages pass the same cleaning (`domain/secrets.ts`).
  No `console` in committed code.
- **Time.** All times are stored in UTC; the schedule is read in Kyiv time. Code reads the time from the injected `Clock`, never from `Date.now()`.
- **Text of the bots.** Every string a person reads (a post's fixed words, every reply of the admin bot) is Ukrainian and lives in one
  module of strings, not inline in the handlers.

## 4. Test tooling

| Kind | Runner | Where | What it uses |
| ---- | ------ | ----- | ------------ |
| Unit | Jest (ts-jest), with Istanbul coverage | `packages/bot/test/unit/` | hand-written fakes of the ports and a fixed `Clock`; no I/O |
| Integration | Jest | `packages/bot/test/integration/` | MongoDB of the production version in a container (Testcontainers), a replica set of one member, one database per test worker, emptied between tests; the adapters of Tavily, Gemini and Telegram against local stub HTTP servers that replay recorded answers |
| End-to-end | Jest, the project's `e2e` command | packages/bot/test/e2e/ | the built process started as in production, against the MongoDB container and stub servers of the Telegram Bot API, Tavily and Gemini, with a seeded clock; a spec drives the admin bot by sending updates and reads what the stub Telegram received |

The node-ts adapter's end-to-end runner is Cypress, which drives a browser; `packages/bot` has no web page, so its end-to-end specs run in Jest
against the stub servers. The flows and the task that owns each spec are the [end-to-end coverage matrix](./e2e-matrix.md); how a spec
starts the process, drives the stubs and moves its clock (a preload that replaces `Date` in the process, so the process itself is unchanged) is
in the [README of the specs](../../packages/bot/test/e2e/README.md).

Manual tests (`packages/bot/test/manual/`, the `test:manual` command) call the real services with the owner's keys; no CI job and no coverage
runs them. The labelled fixture of the selection (task 3.4) is one. The script loads the git-ignored `.env.manual` at the root (only `GEMINI_API_KEY` and
`TAVILY_API_KEY`) with `--env-file-if-exists`, so a suite without its key is skipped; `.worktreeinclude` lists the file so that the runtime copies it into
its worktrees (a worktree made by `git worktree add` needs the copy by hand). Agents never read it (the `Read` denial of `.env` files stays); a worker runs
`test:manual` only when its task says so.

The coverage gate applies to `packages/bot` and to every workspace of the service; in the service only the process entries (`src/main.ts`) are left out. In `packages/bot` the exclusions (`src/main.ts`, type-only files) are listed with their reason in its Jest
configuration. The fixtures of the external services are recorded answers, committed under `test/fixtures/`, with no key or token in them.

**The web app** (`apps/web`, [record 0007](../development-plan/cross-cutting/decisions/0007-the-web-application.md)): Jest with Testing
Library in jsdom, compiled by `next/jest`, under `apps/web/test/unit/`; its end-to-end specs under `apps/web/e2e/` run Playwright against the
built app at a desktop's and a phone's (360 pixels) width. On a developer's machine Playwright drives the installed Chrome; CI installs
Chromium (the jobs `apps/web end-to-end`, one for each part of the specs). The specs run against the real API: `npm run e2e -w apps/web` builds the API and what it needs, and Playwright
starts three processes (`apps/web/playwright.config.ts`): the backend (`apps/api/test/e2e/support/backend.mjs`: PostgreSQL and Redis in
containers, the stub of Cognito of the API's tests run by Node's type stripping, the built API with a random `SESSIONS_KEY`), the built web app,
and an edge of a few lines (`apps/web/e2e/support/edge.mjs`) that gives the browser one origin as Caddy does, `/api/*` to the API and the rest
to the web app. The backend needs Docker; a spec makes its own accounts with a unique email, through the API (`apps/web/e2e/support/account.ts`).
The backend also starts the built runner for a runner group of its own, with one local server in place of Tavily, Gemini and Telegram (`apps/api/test/e2e/support/run-services.mjs`): a spec that needs a real run moves its bot into that group; every other bot is not run.

**CI** (`.github/workflows/ci.yml`): `static checks` (lint, which runs ESLint once for each workspace and once for the rest of the repository with `tools/lint/eslint-by-workspace.mjs`, so that its peak memory stays near 2.4 GB instead of 4.7 GB; typecheck, boundaries, the deployment scripts and the compose file, the
documentation checks, and `tools/web-e2e-parts/check.mjs`, which lists the web's end-to-end tests whole and by part and fails when a test is in no part or in two, or when a job is not among the needs of `verify`); a test job with the coverage gate for the service's workspaces, listed from the profile's coverage packages, on
Node.js 24: `packages/modules` in a job of its own and the other workspaces in one (`the other workspaces tests`), a step for each, so that a failure names the workspace; `packages/bot (tests, end-to-end, image)` on Node.js 22 (the frozen reference keeps its image on 22), one step for each check; `apps/web end-to-end` in four jobs, one for each part of
`apps/web/e2e/parts.json` (`ordinary-1` to `ordinary-3`, and `alone`, the specs that run by themselves); `infrastructure` (the Terraform files, formatted, validated and tested without an account by Terraform and by OpenTofu, a step each); `service stack`, which builds the service's images and starts the whole stack under Docker and under Podman;
and `service deployment`, the rehearsal of the deployment under Podman on both platforms, in two scenarios on each (`release`, `server`; `deploy/service/server/rehearsal.sh podman <scenario>`). The required check `verify`
waits for every one of them and holds each changed file to the gate, so a new job is required once `verify` needs it, and a part that fails, is cancelled or did not run turns it red. A push to `develop` runs no job: the ruleset wants a pull request up to date with it, so what is merged has just passed as the same tree.

**The parts of the web's end-to-end specs** (I-192): `E2E_PART` names one (`apps/web/playwright.config.ts`); with none, `npm run e2e -w apps/web` runs everything in the order of before, the ordinary projects and then the chain of the specs that run by themselves. An ordinary part runs the specs that `parts.json` lists for it, and the last one every spec that no other part lists, so a new spec is run without anyone adding it to a list. `alone` runs the chain with no ordinary project before it. CI keeps the report of each part (the artifact `e2e-report-<part>`, 14 days), which says what each spec took: balance the lists by it when a part falls behind the others.

## 5. Definition of done: stack items

- `npm run typecheck`, `npm run lint` and the project's `check:boundaries` pass.
  The push gate runs `check:boundaries` after its other steps for a change of the service's workspaces (`gate.steps` of `harness-profile.json`), so a boundary that CI holds is held before the push.
- The project's own harness settings, which the framework's profile file does not define yet, are in `harness-custom.json` at the root, read by the project's tools through `tools/harness-custom/custom.mjs` ([harness-framework#279](https://github.com/AndLD/harness-framework/issues/279)); a setting that the framework adopts moves to the profile and leaves that file. The documentation checks (`checks.project` of `harness-profile.json`, run by the push gate and by CI) hold the step `wave maps in step with their flows`: `flow-waves --check` on every flow whose map is on. To back it out, remove its command from `checks.project` and its step from the `changes` job of `ci.yml`.
- `npm run test:coverage` holds the coverage gate, with the integration tests run against the MongoDB container.
- A change of a user flow updates its end-to-end spec and the end-to-end coverage matrix, and `npm run e2e` passes.
- A new environment value is in `.env.example` with an example value and in the configuration schema; a new owner-edited setting is
  described in the [guide of the first version](../operations/first-version.md#the-files-the-owner-edits).
- A new collection says in `RUN_ID_FIELD` (`src/infrastructure/mongodb/collection-name.ts`) where its documents hold the id of a search run, if they do: `/clear` deletes by it.
- A change of the store's shape that existing data must follow comes with an idempotent migration script run at start-up.

## 6. Agent runtime

The agent-runtime adapters of the profile: claude-code (Claude Code: CLAUDE.md that imports the entry file, hooks in .claude/settings.json, Read deny rules, skills in .claude/skills). The repository host: github (GitHub: repository rulesets for the protected branches, GitHub Actions workflows, pull requests with the gh command line).
