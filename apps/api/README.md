[← README](../../README.md)

# `apps/api` — the API

The server behind the website, built with NestJS: the HTTP endpoints of the accounts, the cabinet and the admin area, under `/api`. It
puts the modules together and holds no rule of its own. At its start it brings the database's schema up to date, and it gives the bots'
schedules to the queue. It only encrypts tokens and keys: it cannot read them back.

It also holds two commands of the server's owner: `dist/operator.js` (on a server, `service.sh account …`,
[the guide of the service](../../docs/operations/service-deployment.md)) and `npm run migrate:0.1.0`, which moves the data of the first
version ([task 11.8](../../docs/development-plan/phases/phase-11-bots-on-the-service/11.8.md)).

## Run

It needs PostgreSQL and Redis; the whole service at once is in [the development guide](../../docs/engineering/development.md). Alone, after
`npm ci && npm run build` at the root, from a copy of [`.env.example`](./.env.example) with your values, which Git ignores:

```bash
cp -n apps/api/.env.example apps/api/.env
```

```bash
node --env-file=apps/api/.env apps/api/dist/main.js
```

## Test

The tests start PostgreSQL and Redis in containers, so Docker must be running:

```bash
npm run test -w apps/api
```

## What it may depend on

[`@quaerentor/modules`](../../packages/modules/README.md) through each module's public entry, the
[contracts](../../packages/contracts/README.md) and the [kernel](../../packages/kernel/README.md); never another app
(`npm run check:boundaries`).
