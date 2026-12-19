[← Design records](./README.md)

# 0003 — The store: PostgreSQL on Neon with Prisma, its environments and migrations, and the move of the data of 0.1.0

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

The first version keeps its runs, candidates, news items, posts, outlets, feeds and switches in MongoDB on Atlas's free cluster, through the
official driver. The service adds data that is relational: users and their sign-in methods, roles and permissions, plans and a user's limits,
bots with versioned configurations, destinations and runs, and later subscriptions, payments, promo codes and referrals, each with foreign keys
and unique rules. Record 0002 ([9.2](../../phases/phase-9-service-design/9.2.md)) needs transactions that lock rows (the limit of runs),
conditional updates (a run's state machine), the pooled connection, and migrations that expand first and contract later. The owner answered
T5 and T6 on 2026-12-10: PostgreSQL, managed outside Oracle and never on the backend's VM (T9), on Neon's free tier in a region near the VM,
its branches for the environments, Supabase the fallback; and Prisma.

The limits of Neon's Free plan (read from neon.com, plans and regions, on 2026-12-12): **1 GB** of storage and **100 compute-unit hours** a
month per project, **10 branches**, a compute that **scales to zero** after 5 minutes idle (not changeable on Free); in Europe the regions are
AWS Frankfurt (`aws-eu-central-1`) and London. The pooled endpoint is PgBouncer in transaction mode (the `-pooler` host). Supabase's Free plan:
500 MB, and a project with little activity over 7 days may be paused.

## Options

**The engine (T5)**

1. **Stay on MongoDB** (Mongoose or the driver) — no move of the engine, the Atlas cluster stays; the relations, foreign keys and row locks of
   the service are rebuilt by hand, and multi-document transactions need the replica set.
2. **PostgreSQL** — relations, constraints, row locks (`for update`) and conditional updates are native; the data of 0.1.0 moves once.

**The ORM (T6)**

1. **Prisma** — a typed client generated from one schema, migrations as SQL files kept in the repository, a Nest.js recipe; interactive
   transactions; no `for update` in its query API (a raw query inside the transaction).
2. **Drizzle** — lighter, SQL-shaped, locks in its query API; a younger migration tool.
3. **The driver alone** (`pg`) — nothing to learn; every row mapped and every migration written by hand.

**Where it runs**

1. **A container on the VM** — no outside limits; takes memory the VM lacks, and its backups are ours (the owner's T9 rules it out).
2. **Neon's free tier** — managed, branches per environment, point-in-time restore within its window; compute hours and storage are capped.
3. **Supabase's free tier** — managed PostgreSQL with more around it; 500 MB, and pausing when idle.

## Decision

**PostgreSQL on Neon, with Prisma** (the owner's answers to T5 and T6).

### Where it runs

| Environment | Database |
| ----------- | -------- |
| production | the Neon project's default branch, in `aws-eu-central-1` (Frankfurt), the region nearest to Oracle's European regions; if production's VM ends up elsewhere (T17), the project is made in the region nearest to it before any data |
| development | a branch of the same project (`development`), made from production's schema, never from its data; Q33 |
| the owner's machine | a PostgreSQL container of the compose files (record 0006, [9.6](../../phases/phase-9-service-design/9.6.md)) |
| the tests | a PostgreSQL container per test run, a database per test worker, as the store's tests of 0.1.0 run against MongoDB |

Each environment has its own role and password; the connection strings are secrets of the environment, never of the repository.

### Connections

- The API and the runner connect through Neon's **pooled** endpoint (transaction mode), as record 0002 asks; Prisma's client is built with
  its PostgreSQL driver adapter on that address.
- The migrations use the **direct** (unpooled) address, set in Prisma's configuration for its command line only: a migration through the
  pooler can leave its advisory lock held.
- Nothing polls the database: the health check of a process does not query it, and the runners' heartbeats go to the queue's Redis, so that
  an idle service lets the compute scale to zero and spends no compute hours.

### Prisma in the modules

- One Prisma schema, split into one file per module in a schema folder, in `packages/modules`; a table belongs to the module whose file holds
  it, and only that module's repositories write it (record 0002). The generated client is imported only by the repositories, in each module's
  infrastructure; the domain never sees a Prisma type.
- **Row locks** are a raw `select … for update` inside an interactive transaction; **conditional updates** are `updateMany` with the expected
  state in its `where`, whose count says whether the row moved.
- Ids are UUIDs (version 7, ordered by time) made by the application; times are `timestamptz` in UTC; money, when it comes, is an integer of
  cents with its currency.
- A table that holds a secret (a token, a key, a header of a data request) holds its ciphertext only (record 0008, [9.8](../../phases/phase-9-service-design/9.8.md)).

### Migrations

- Prisma's migrations, as SQL files reviewed in the pull request that adds them; never `migrate dev` against Neon.
- `migrate deploy` runs once per deployment, before the new API starts serving; the runner never migrates and refuses to start on a schema
  older than it needs. Neon's branch of development takes each migration first.
- **Expand, then contract** (record 0002): a release only adds; the code moves; a later release drops the old shape.

### Backups

Neon's restore window is the first line. Beside it, a nightly `pg_dump` of production, encrypted, goes to Oracle's Object Storage (record
0006) and is kept 30 days; a failed backup is an admin notification ([notifications](../../../product/README.md#versions-of-the-product)). A
restore is tried on the development branch once before production moves.

### The move of the data of 0.1.0

The move ([11.8](../../phases/phase-11-bots-on-the-service/11.8.md)) reads the owner-edited files and the MongoDB of 0.1.0 and writes the
owner's account and bot:

| 0.1.0 | The service |
| ----- | ----------- |
| the search criteria, the topics, the template, the sources file, the schedule, the retention, `TELEGRAM_CHANNELS` | the owner's bot: its configuration's first version, its destinations with the template, its schedule and time zone |
| the switches of the sources and the schedule's times set from the admin bot | the bot's settings, which take the place of the files' values as in 0.1.0 |
| runs, news items, posts with their message ids per channel | the bot's runs, items and posts with their deliveries, so that the retention, the take-down and the repeat checks go on across the move |
| the candidates' records | those of the last 30 days |
| outlets and feeds | the library's outlets and feeds, with the owner's bot's preferences (an outlet switched off becomes blocked for the bot) |

- Every row keeps its id of 0.1.0 in a unique `legacy_id`, so a second run writes nothing; a **dry run** prints what it would write and
  writes nothing.
- It runs between two scheduled runs of `packages/bot`, which is stopped first (16.5); the Atlas cluster is kept, read-only, until the owner
  accepts the service, then the owner deletes it.

## Consequences

- **Easier:** the rules of record 0002 are the database's own; the schema is typed from end to end; development is a branch, made in seconds.
- **Harder:** two stores until production moves; a raw query for each row lock; the compute hours of the Free plan are shared by production and
  development, and a busy service keeps the compute awake.
- **Risks:** [R18](../risk-register.md): the compute hours or the 1 GB are spent and the database stops until the month ends. The admins
  are told when either nears its limit; the fallbacks are Neon's paid plan or Supabase (a dump and a restore, one connection string), the
  owner's choice when it comes.
- **Done by:** the store and its migrations ([10.4](../../phases/phase-10-service-foundation/10.4.md)), the move of 0.1.0
  ([11.8](../../phases/phase-11-bots-on-the-service/11.8.md)), the hosting (record 0006).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) names the store and the ORM.

## Cited by

[10.4](../../phases/phase-10-service-foundation/10.4.md), [11.8](../../phases/phase-11-bots-on-the-service/11.8.md), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling), [R18](../risk-register.md).
