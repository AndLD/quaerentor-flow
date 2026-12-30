[← README](../../README.md)

# `apps/runner` — the runner

The worker that runs the bots, built with NestJS. It takes the stages of a run from the queue (search, writing, publishing), deletes old
posts, and is the only part that holds the private key that opens users' tokens and keys. A runner takes the bots of its group
(`RUNNER_GROUP`). It serves no website: only a health check.

It never changes the database's schema: it refuses to start until [the API](../api/README.md) has brought it up to date.

## Run

It needs PostgreSQL and Redis; the whole service at once is in [the development guide](../../docs/engineering/development.md). Alone, after
`npm ci && npm run build` at the root and after the API has started
once, from a copy of [`.env.example`](.env.example) with your values, which Git ignores:

```bash
cp -n apps/runner/.env.example apps/runner/.env
```

```bash
node --env-file=apps/runner/.env apps/runner/dist/main.js
```

## Test

The tests start PostgreSQL and Redis in containers, so Docker must be running:

```bash
npm run test -w apps/runner
```

## What it may depend on

[`@quaerentor/modules`](../../packages/modules/README.md) through each module's public entry, the
[contracts](../../packages/contracts/README.md) and the [kernel](../../packages/kernel/README.md); never another app
(`npm run check:boundaries`).

## The fetching server

The same image also runs a **fetching server** (record 0015, task 28.4): `node dist/fetcher-main.js`, a process of its own with no store, no queue and no key, only its secret
(`FETCHER_SECRET`, in `.env.example`); `node dist/fetching-servers.js` fills the list of them until the admins' page does
([the guide](../../docs/operations/service-deployment.md#9-the-fetching-servers)). Production runs none in `0.2.15`.
