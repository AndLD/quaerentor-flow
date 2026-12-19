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

The client of the API (`src/lib/api`) is generated from the contracts: after a change of them, `npm run generate:api-client` at the root.

## What it may depend on

[`@quaerentor/contracts`](../../packages/contracts/README.md) only: nothing of the backend, which the browser must never receive
(`npm run check:boundaries`).
