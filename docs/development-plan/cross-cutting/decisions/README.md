[← Development plan](../../README.md)

# Design records (RFCs)

A design record, or RFC (request for comments), is the reasoning behind one decision that a task needs **before** it is implemented: the problem, the
options, the choice and what follows from it. It is written when a decision is costly to reverse, when several tasks depend on it, or when people
disagree; a decision that is small and local is made in the task and noted in its log.

## Rules

- **One file per record**, in this folder, named `<number>-<slug>.md` (`0001-event-store.md`). The number is permanent: never renumber, never reuse it.
- **Written before the task, cited by it.** A task that needs a record names it in its description, and it is `accepted` before the task starts.
- **Immutable after acceptance.** A later decision supersedes a record with a new one: the new record says `supersedes 0001`, the old one gets the status `superseded by 0007` and nothing else changes in it.
- **A decision that changes what the product is or does** also goes to the product knowledge, in the same change. The record keeps the reasoning; the specification keeps the result.
- **A risk the decision avoids or accepts** links its row in the [risk register](../risk-register.md).

## Records

| Number | Title | Status | Date |
| ------ | ----- | ------ | ---- |
| [0001](./0001-search-selection-and-budget.md) | How the criteria become searches, and how the model selects, deduplicates and ranks within the free tiers | accepted | 2026-12-02 |
| [0002](./0002-architecture-of-the-service.md) | The architecture of the service: its modules, the runner and its queues, the fate of `packages/bot`, the layout of the repository | accepted | 2026-12-12 |
| [0003](./0003-the-store.md) | The store: PostgreSQL on Neon with Prisma, its environments and migrations, and the move of the data of 0.1.0 | accepted | 2026-12-12 |
| [0004](./0004-the-queue.md) | The queue: BullMQ on Redis 8 behind the `JobQueue` port, with retries, dead letters and the bots' schedules | accepted | 2026-12-12 |
| [0005](./0005-identity-and-access.md) | Identity and access: one Cognito user pool, the service's own pages, Amazon SES, and roles made of a static catalog of permissions | accepted | 2026-12-12 |
| [0006](./0006-hosting-edge-and-tls.md) | Hosting, edge and TLS: an Ampere VM of Oracle's free tier (AMD micro VMs the fallback), Caddy with Let's Encrypt, compose files for Podman and Docker, and Terraform | accepted | 2026-12-12 |
| [0007](./0007-the-web-application.md) | The web application: one Next.js app for the public site, the cabinet and the admin area, in two languages, with live notifications | accepted | 2026-12-12 |
| [0008](./0008-secrets-and-costs-of-users-bots.md) | The secrets and the costs of users' bots: a hybrid post-quantum envelope that only the runners open, and each user's own keys | accepted | 2026-12-12 |
| [0009](./0009-the-payment-gateway.md) | The payment gateway: Creem as the seller of record, behind the `PaymentGateway` port, with the trial, the limits and the promo codes kept by the service (replaces the Paddle of 0002) | accepted | 2026-12-31 |
| [0010](./0010-support-and-incidents.md) | Support and incidents: conversations with the users and incidents by fixed rules, built in the service, with Sentry for the errors of the code | accepted | 2026-12-31 |
| [0013](./0013-the-test-mode.md) | The test mode: a new user's first runs on the service's own keys, and the service's own Telegram bot (replaces part of 0008) | accepted | 2026-12-21 |
| [0015](./0015-reading-from-outside.md) | Reading from outside: one door for every request, a queue and a limit for each source, and fetchers that can run apart | accepted | 2026-12-30 |

## Template

Copy this into a new file, fill it in, and add a row to the table above.

```markdown
[← Design records](./README.md)

# <number> — <title>

**Status:** proposed | accepted | rejected | superseded by <number> · **Date:** YYYY-MM-DD · **Deciders:** <names>

## Context

What problem needs a decision, what is known, and what limits the choice (requirements, deadlines, the state of the code).

## Options

1. **<option>** — what it is; what it costs; what it risks.
2. **<option>** — …

## Decision

The option chosen, and why it wins over the others in this context.

## Consequences

What becomes easier, what becomes harder, what must now be done (the tasks that carry it out), and the risks it leaves.

## Cited by

The tasks and documents that rely on this record.
```
