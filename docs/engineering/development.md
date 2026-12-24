[← README](../../README.md)

# Developing the service

How to start the service on your machine, make the keys of its secrets, and work on the repository. What each part is: the READMEs of
[the website](../../apps/web/README.md), [the API](../../apps/api/README.md), [the runner](../../apps/runner/README.md),
[the modules](../../packages/modules/README.md), [the contracts](../../packages/contracts/README.md) and
[the kernel](../../packages/kernel/README.md).

You need Node.js 24.7 or later (`nvm use` picks it from `.nvmrc`), and Docker or Podman for the whole service and for the tests that
need a database. Once, after a clone or a change of the dependencies:

```bash
npm ci && npm run build
```

## Running the service

The service for many users ([record 0002](../development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md)) is being built beside the
process of [the first version](../operations/first-version.md). One command builds and starts all of it on your machine: the web app, the API, the runner, PostgreSQL, Redis and Caddy
([deploy/service/compose.yaml](../../deploy/service/compose.yaml)), under Docker or Podman. The process of `packages/bot` need not be stopped: they share
nothing.

```bash
npm run stack:up
```

With Podman (`podman compose`, or `podman-compose`), run the same file:

```bash
podman compose -f deploy/service/compose.yaml up -d --build
```

The website is then at <http://localhost:8080> (its API under `/api`); `HTTP_PORT` changes the port. Stop it with `npm run stack:down`, or
`podman compose -f deploy/service/compose.yaml down`; add `-v` to also delete its data.

Every value has a default for this machine. To change one, copy the example file of the service to `.env` beside it (git ignores it):
`apps/api/.env.example`, `apps/runner/.env.example` and `apps/web/.env.example` list them. `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are read from your shell.

Signing in needs a user pool of Amazon Cognito: [the guide of the sign-in](../operations/identity.md) makes one, connects the API to it, and leads
to the first sign-up. Without one everything starts, and no one can sign in.

On a server the service has HTTPS on its own domain: [the guide of the service](../operations/service-deployment.md).

### The keys of the secrets

A bot's Telegram token and a user's keys are kept encrypted ([record 0008](../development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md)):
the API holds the public key (`SECRETS_PUBLIC_KEY`) and only encrypts, the runners hold the private key and open what they need. Each
environment has its own key pair, made once with Node.js 24.7 or later after `npm run build`:

```bash
node -e "import('@quaerentor/modules/secrets').then(({ generateSecretKeyPair }) => console.log(generateSecretKeyPair('2026-12')))"
```

The public key goes to the API's environment; the private key to the runners' only, and its backup, encrypted with a passphrase, stays with
the owner outside the servers. A new pair gets a new id: the runners keep the old private key beside the new one until every record has
moved to the new id: `service.sh rotate-secrets run` moves them, and `check` tells when none is left ([the steps](../operations/service-deployment.md#5-deploy-check-roll-back)).

## Working on this repository

- The rules for agents and people: [AGENTS.md](../../AGENTS.md).
- Every value of the harness: the [project profile](../profile.md), generated from `harness-profile.json`.
- The development plan: the [plan index](../development-plan/README.md).
- The harness is a copy of the framework in `harness/`, recorded in `harness.lock.json`. `npm run docs:check` runs every check of the
  framework, and `npm run harness -- sync --local` regenerates the managed files after a change of the profile file.

Before a pull request:

```bash
npm run lint && npm run typecheck && npm run check:boundaries
```

```bash
npm run test:coverage && npm run test:deploy
```
