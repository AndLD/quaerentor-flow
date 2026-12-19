[← README](../../README.md)

# `@quaerentor/contracts`

What the parts of the service promise each other: the schemas (Zod) of the API's requests and answers, its routes and its OpenAPI
description, and the payloads of the queue's jobs. A change here changes what the website, the API and the runner all expect.

## Build and test

From the repository root:

```bash
npm run build -w packages/kernel -w packages/contracts
```

```bash
npm run test -w packages/contracts
```

## What it may depend on

The [kernel](../kernel/README.md) and libraries from outside; nothing else of the project (`npm run check:boundaries`).
