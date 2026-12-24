[← README](../../README.md)

# `apps/web` — the website

The website of the service, built with Next.js: the public site, the account pages, the **cabinet** where a user runs their bots, and the
**admin area**. Its texts are in Ukrainian and English (`src/messages`). It holds no data of its own: it asks the API.

## Run

From the repository root, after `npm ci && npm run build`. The whole service at once is in
[the development guide](../../docs/engineering/development.md); the website alone, with an API that already runs (`API_URL`, see
[`.env.example`](./.env.example)):

```bash
npm run dev -w apps/web
```

## Test

```bash
npm run test -w apps/web
```

The end-to-end specs build the website and the API and start them with stand-ins of the outside services. They need Docker, and Google
Chrome on a developer's machine:

```bash
npm run e2e -w apps/web
```

Each checkout takes ports of its own from its path (`e2e/support/ports.ts`), so two worktrees run the specs at once without testing each
other's code. A run stops when a port is taken; `E2E_PORT_BASE=<port>` moves the run to another block of seven.

The types of the client of the API (`src/lib/api/schema.gen.d.ts`) are generated from the contracts and are not kept in Git: `typecheck`, `lint`, `typegen` and `build` write them first, and `npm run generate:api-client` at the root writes them by hand (an editor needs them once after a clone).

## What it may depend on

[`@quaerentor/contracts`](../../packages/contracts/README.md) only: nothing of the backend, which the browser must never receive
(`npm run check:boundaries`).
