[← README](../../README.md)

# `@quaerentor/kernel`

The small shared ground of the service: the clock as a port, typed results, the queue of jobs as a port, the reading of the environment,
and the terms that several modules name alike.

## Build and test

From the repository root:

```bash
npm run build -w packages/kernel
```

```bash
npm run test -w packages/kernel
```

## What it may depend on

Libraries from outside only; nothing else of the project (`npm run check:boundaries`).
