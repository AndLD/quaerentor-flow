[← Design records](./README.md)

# 0004 — The queue: BullMQ on Redis 8 behind the `JobQueue` port, with retries, dead letters and the bots' schedules

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

Record 0002 ([9.2](../../phases/phase-9-service-design/9.2.md)) splits a run into three stages (search, writing, publishing), each a consumer of
its queue in the runner, prefixed by the bot's runner group, retried with an exponential backoff and ending in dead letters; the API starts
the runs (a schedule's tick, "run now", a preview) and the runner hands each stage to the next. The bots' schedules, of many users in their own
time zones, need delayed and repeated jobs. The broker runs on production's VM (an Ampere shape of 2 GB or more, the AMD micro VMs of 1 GB as
the last fallback, [T9 and T17](../open-questions.md)), beside the web app, the API and the runner, so its memory counts. The owner answered T7
on 2026-12-10: BullMQ on Redis or Valkey on the VM, behind a `JobQueue` port that only one adapter implements; the schedules live in
PostgreSQL and the queue mirrors them, so that another queue needs only an adapter. On 2026-12-12 the owner chose Redis over Valkey: Redis 8,
the open-source release under the AGPLv3, from its official image, run unmodified.

## Options

1. **BullMQ on Redis or Valkey** — a library over a key-value server: retries with exponential backoff, delayed jobs, job schedulers (repeated
   jobs with a time zone), job ids that drop duplicates, failed jobs kept for inspection, and Nest.js support. The server takes some tens of MB.
   The server is Redis or Valkey, its BSD-licensed fork, which speaks the same protocol: Redis 8 is again open source (AGPLv3, beside its
   other licences), and the AGPL asks nothing of a service that runs it unmodified as a separate process; Valkey's licence asks nothing at all.
2. **RabbitMQ** — a real broker with dead-letter exchanges; delayed jobs need a plugin; heavier in memory (an Erlang VM of a few hundred MB).
3. **Kafka** — a log for streams far larger than these; the most memory, and no delays or schedules of its own.
4. **Amazon SQS and SNS** — managed, a free tier of a million requests a month, nothing to host; but a delay of 15 minutes at most, no
   schedules (EventBridge Scheduler beside it), a stand-in such as LocalStack for the tests, a dependency on AWS, and polling that spends the
   requests.

## Decision

**BullMQ on Redis 8**, on the VM, behind the `JobQueue` port (the owner's answer to T7, option 1, and the owner's choice of Redis of
2026-12-12): the open-source release under the AGPLv3, from the official image, run unmodified, so the AGPL asks nothing of the service.
Valkey speaks the same protocol, so it could take Redis's place with no change of code.

### The port

`JobQueue` (in the kernel, record 0002) is the only way the modules send, schedule and consume jobs: `send(queue, job, options)` with a job
id, a delay and the retries; `schedule(id, rule, job)` and `unschedule(id)` for the repeated jobs; and `consume(queue, handler, options)`
with the concurrency. Only its BullMQ adapter imports BullMQ; the tests of the modules use an in-memory adapter of the same port. A job's
payload is a schema of `packages/contracts`, checked when it is consumed.

### The queues

| Queue | Sent by | Consumed by | What a job is |
| ----- | ------- | ----------- | ------------- |
| `<group>.runs` | the schedules, the API ("run now", a preview) | the runner | start a bot's run: check the limit and record it (record 0002's transaction) |
| `<group>.search` | the start of a run | the runner | the search stage of one run |
| `<group>.writing` | the search stage | the runner | the AI stage of one run |
| `<group>.publishing` | the writing stage, a resend | the runner | the publishing stage of one run or one resend |
| `maintenance` | the schedules | the runner | the retention's pass, the check of the feeds, the backups' check |
| `account-erasure` | the schedule (once an hour) | the API | the erasure of the accounts whose 30 days have passed |
| `notify` | any module of either process | the API | a notification to store, push to the open pages and send by email |

`<group>` is the bot's runner group (`default` unless an admin sets another), so a runner started with a group consumes only its group's
queues (record 0002).

### Retries and dead letters

- A stage's job is tried again on a **passing** failure (a timeout, a network error, an overload, a limit of requests) with an **exponential
  backoff**: search 3 tries from 30 s; writing 3 tries from 10 minutes (0.1.0's later tries of the language model, 10 and 15 minutes, become
  this backoff); publishing 4 tries from 5 s, or the wait a network's limit names. The numbers are configuration.
- A **lasting** failure (a key or a token refused, a configuration that fails its check) is not retried: the handler marks the job
  unrecoverable and fails the run with the reason at once.
- A job that has spent its tries stays in the queue's **failed** set: the **dead letters**. They are kept 30 days, listed on the admin area's
  page of the queues, and retried or deleted from there (`queues.manage`); "failed jobs piling up" is an admin notification. The run they
  belong to is failed with the reason when the last try fails, so a retry from the dead letters moves it again only through record 0002's
  conditional update.
- **Handlers are idempotent by the job's id**: a job delivered twice (a runner that stopped mid-job, a retry) does nothing the first delivery
  already did, by the run's state machine and the stored message ids (record 0002).

### The schedules

- A bot's schedule lives in PostgreSQL, in the `bots` module, which is the truth; the queue only **mirrors** it as a job scheduler of the
  bot (its id is the bot's id), with the bot's times and time zone. A save of the schedule, a pause and a resume upsert or remove the scheduler
  after the transaction commits.
- At every start the API **reconciles** the queue with the store: every active bot gets its scheduler, and a scheduler with no active bot is
  removed. A lost Redis is therefore a restart, not a loss of the schedules.
- A run that the limit refuses, or that finds the bot already running, does not start and is recorded as skipped, as 0.1.0 skips a
  scheduled run in a clearing.
- The jobs of the `maintenance` queue are schedulers of the service, reconciled the same way.
- **The erasure of accounts is the API's, not the runner's** (task 12.18): it needs the key of the sessions, which opens the refresh token a deletion kept, the
  client of the user pool, and the bucket that holds the avatars, which only the API has (record 0005, record 0006). Its schedule, once an hour, is set by
  the API at its start like the others, and a pass that stops in the middle is finished by the next one.

### Redis on the VM

- The official Redis 8 image, unmodified, as a container of the compose files (record 0006, [9.6](../../phases/phase-9-service-design/9.6.md)), reachable only from the service's private
  network, with a password.
- `maxmemory` of 128 MB on an Ampere VM, 64 MB on the AMD micro VMs of production's fallback (record 0006), and the eviction policy
  `noeviction`, which BullMQ requires: a full Redis refuses new jobs rather than drop old ones,
  and the admins are told that a resource is near its limit.
- Persistence: an append-only file written every second on a persistent volume, so that the delayed jobs and the dead letters survive a
  restart; the schedules survive by the reconciliation in any case.
- Completed jobs are removed after a day (their result is in the store); failed ones after 30 days.

### Tests

- Unit tests of the modules use the in-memory adapter of `JobQueue`.
- The adapter's integration tests run against a Redis container (as the store's tests run against a database container), with a queue
  prefix per test worker; they cover a retry with backoff, a job that ends in the dead letters, a duplicate job id dropped, a scheduler
  upserted and reconciled, and a consumer that only takes its group's queues.

## Consequences

- **Easier:** delays, schedules in time zones, retries and dead letters come with the library; another broker is a new adapter of
  `JobQueue`, since the schedules are in the store and the payloads in the contracts.
- **Harder:** one more stateful container on the VM, with its volume and its password; the backoff of the writing stage keeps a run open for up
  to about half an hour, as 0.1.0 does.
- **Risks:** a Redis that is lost loses the jobs in flight: their runs stay in a non-terminal state, so the runner's start fails any run
  that has had no progress for an hour with the reason, and the user is told; a Redis full of jobs refuses the runs (the memory alarm).
- **Done by:** the port and the adapter ([10.5](../../phases/phase-10-service-foundation/10.5.md)), the schedules and their mirror
  ([11.3](../../phases/phase-11-bots-on-the-service/11.3.md)), the stages ([11.4](../../phases/phase-11-bots-on-the-service/11.4.md)–[11.6](../../phases/phase-11-bots-on-the-service/11.6.md)),
  the runner groups ([11.7](../../phases/phase-11-bots-on-the-service/11.7.md)).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) names the queue.

## Cited by

[10.5](../../phases/phase-10-service-foundation/10.5.md), [11.3](../../phases/phase-11-bots-on-the-service/11.3.md), [11.7](../../phases/phase-11-bots-on-the-service/11.7.md), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling).
