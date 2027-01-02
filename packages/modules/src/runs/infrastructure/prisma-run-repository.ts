import {
  FINISHED_RUN_STATES,
  NO_READERS,
  REVIEW_AT_END,
  REVIEW_STATE,
  RUN_STATE,
  RUN_TRIGGER,
  SKIP_REASON,
  STAGE,
  STAGE_STATE,
  UNPUBLISHED_TRIGGERS,
  type ReaderFeed,
  type ReviewAtEnd,
  type ReviewState,
  type RunStage,
  type RunState,
  type RunTrigger,
  type SkipReason
} from '@quaerentor/kernel'
import { isDeepStrictEqual } from 'node:util'
import { BOT_STATE, DESTINATION_MODE, draftOverLive, NETWORK, readStoredConfiguration } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { USER_ACCESS } from '../../accounts/index.js'
import { UnreadableBotError } from '../../bots/index.js'
import { reached, rollingWindowStart } from '../../plans/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type {
  NewReview,
  ReviewDecision,
  RunRepository,
  StartOutcome,
  StartRequest
} from '../application/run-repository.js'
import {
  type ReviewEdit,
  RUN_FAILURE,
  type RunFailure,
  type StoredReview,
  type StoredRun
} from '../application/stored-run.js'
import {
  type CandidateFate,
  type CandidateRecord,
  type JudgedCandidate,
  type JudgedCandidateRecord,
  KEPT_FATES,
  type KeptHost
} from '../application/candidate-record.js'
import { WAITING_STAGES, type StageRecord, type Stages } from '../domain/run-flow.js'
import type { TestRunLimits, TestUsage } from '../domain/test-runs.js'

/** The finished states after which a run's window is covered: the next run starts where it ended. */
const COVERED: RunState[] = [
  RUN_STATE.Published,
  RUN_STATE.Rejected,
  RUN_STATE.NotDelivered,
  // A post that waits for review, was discarded or expired took its items: the next run starts where it ended (task 24.1)
  RUN_STATE.AwaitingReview,
  RUN_STATE.Discarded,
  RUN_STATE.Expired
]
const UNFINISHED: RunState[] = Object.values(RUN_STATE).filter((state) => !FINISHED_RUN_STATES.includes(state))

/** The triggers of the runs that publish to the live destinations of a bot. */
const RUNS_FOR_LIVE_CHANNELS: readonly RunTrigger[] = [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual]

/** The settings a test of the draft takes, the draft over the live ones, each read as the store reads them (I-179); what cannot be read stops the test with the bot's error. */
function draftOverLiveOf(botId: string, live: unknown, draft: unknown): unknown {
  const [liveReading, draftReading] = [readStoredConfiguration(live), readStoredConfiguration(draft)]
  if (!liveReading.readable) throw new UnreadableBotError(botId, liveReading.problems)
  if (!draftReading.readable) throw new UnreadableBotError(botId, draftReading.problems)
  return draftOverLive(liveReading.configuration, draftReading.configuration)
}

/** The destinations of a stored configuration; one stored with no mode is live. */
function destinationsOf(configuration: unknown): readonly { id: string; mode: string; network?: string }[] {
  const { destinations } = configuration as {
    destinations: readonly { id: string; mode?: string; network?: string }[]
  }
  return destinations.map(({ id, mode, network }) => ({
    id,
    mode: mode ?? DESTINATION_MODE.Live,
    ...(network !== undefined && { network })
  }))
}

/** Whether the configuration has a digest whose owner's own chat is off, which the bot's readers may still get the posts of (task 27.2). */
const hasOffDigest = (configuration: unknown): boolean =>
  destinationsOf(configuration).some(({ network, mode }) => network === NETWORK.Digest && mode === DESTINATION_MODE.Off)

/** Whether the configuration has destinations and none is live. */
const hasNoneLive = (configuration: unknown): boolean => {
  const destinations = destinationsOf(configuration)
  return destinations.length > 0 && !destinations.some(({ mode }) => mode === DESTINATION_MODE.Live)
}

interface RunRow {
  readonly id: string
  readonly botId: string
  readonly userId: string
  readonly botVersion: number
  readonly runnerGroup: string
  readonly trigger: string
  readonly byAdmin: boolean
  readonly startedBy: string | null
  readonly wider: boolean
  readonly destinationId: string | null
  readonly state: string
  readonly skipReason: string | null
  readonly windowFrom: Date | null
  readonly windowTo: Date | null
  readonly stages: unknown
  readonly review?: ReviewRow | null
  /** The bot's user now, who may be another than the one the run was counted to: the bot was handed over since (task 22.6). */
  readonly bot?: { readonly userId: string }
  readonly createdAt: Date
  readonly updatedAt: Date
}

interface ReviewRow {
  readonly state: string
  readonly expiresAt: Date | null
  readonly waitHours: number
  readonly atEnd: string
  readonly freeItems: boolean
  readonly itemsFreed: boolean
  readonly remindAt: Date | null
  readonly remindedAt: Date | null
  readonly edited: boolean
  readonly edits: unknown
  readonly decidedBy: string | null
  readonly decidedAt: Date | null
}

/** The relations every read of a run takes with it: its review, and the bot's user now (task 22.6). */
const WITH_REVIEW = { review: true, bot: { select: { userId: true } } } as const

function reviewOf(row: ReviewRow): StoredReview {
  return {
    state: row.state as ReviewState,
    noExpiry: row.expiresAt === null,
    waitHours: row.waitHours,
    atEnd: row.atEnd as ReviewAtEnd,
    freeItems: row.freeItems,
    itemsFreed: row.itemsFreed,
    edited: row.edited,
    ...(row.expiresAt !== null && { expiresAt: row.expiresAt }),
    ...(row.remindAt !== null && { remindAt: row.remindAt }),
    ...(row.remindedAt !== null && { remindedAt: row.remindedAt }),
    ...(row.decidedBy !== null && { decidedBy: row.decidedBy }),
    ...(row.decidedAt !== null && { decidedAt: row.decidedAt }),
    ...(row.edits !== null && { edits: row.edits as ReviewEdit[] })
  }
}

/** A value as the JSON column takes it. */
const json = (value: unknown): Prisma.InputJsonObject => value as Prisma.InputJsonObject

const known = <Value extends string>(values: Record<string, Value>, value: string | null): Value | undefined =>
  Object.values(values).find((candidate) => candidate === value)

function candidateOf(row: Prisma.RunCandidateModel): JudgedCandidateRecord {
  const { topicId, partId, query, title, link, source, summary, publishedAt, foundBy, fate } = row
  const { keptTopicId, keptPartId, importance, excludedGroup } = row
  return {
    topicId,
    ...(partId !== null && { partId }),
    query,
    title,
    link,
    source,
    summary,
    publishedAt,
    foundBy,
    fate: fate as CandidateFate,
    ...(keptTopicId !== null && {
      keptIn: { topicId: keptTopicId, ...(keptPartId !== null && { partId: keptPartId }) }
    }),
    ...(importance !== null && { importance }),
    ...(excludedGroup !== null && { excludedGroup })
  }
}

function storedRunOf(row: RunRow): StoredRun {
  const skipReason = known<SkipReason>(SKIP_REASON, row.skipReason)
  return {
    id: row.id,
    botId: row.botId,
    // Whose the run is to those it tells and those who look for the bot by it: the bot's user now, not the one the run was counted to, which the column keeps (task 22.6)
    userId: row.bot?.userId ?? row.userId,
    botVersion: row.botVersion,
    runnerGroup: row.runnerGroup,
    // Only this repository writes the column, from the typed constants
    trigger: row.trigger as RunTrigger,
    ...(row.byAdmin && { byAdmin: true }),
    ...(row.startedBy !== null && { startedBy: row.startedBy }),
    ...(row.wider && { wider: true }),
    ...(row.destinationId !== null && { destinationId: row.destinationId }),
    state: row.state as RunState,
    ...(skipReason && { skipReason }),
    ...(row.windowFrom && row.windowTo && { timeWindow: { from: row.windowFrom, to: row.windowTo } }),
    stages: row.stages as Stages,
    ...(row.review && { review: reviewOf(row.review) }),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

/**
 * What the limits of record 0013 have left: the user's test runs in all and in 24 hours, and the service's in 24 hours. A run that the service
 * failed, or that never started, counts against none of the user's; the service's limit keeps its keys, so a failed run counts in it.
 */
async function testUsageOf(
  database: Database | Prisma.TransactionClient,
  userId: string,
  at: Date,
  limits: TestRunLimits
): Promise<TestUsage> {
  const counted = { userId, trigger: RUN_TRIGGER.Test, state: { notIn: [RUN_STATE.Skipped, RUN_STATE.Failed] } }
  const since = rollingWindowStart(at)
  // The oldest run that counts in the 24 hours opens a place when it leaves them
  const inDay = async (where: Prisma.RunWhereInput, limit: number): Promise<{ count: number; opensAt?: Date }> => {
    // Nothing is left for them at all: all of the service's day is kept for others
    if (limit <= 0) return { count: 0, opensAt: new Date(at.getTime() + at.getTime() - since.getTime()) }
    const rows = await database.run.findMany({
      where: { ...where, createdAt: { gt: since } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { createdAt: true }
    })
    const oldest = rows.at(limit - 1)
    return {
      count: rows.length,
      ...(oldest && { opensAt: new Date(oldest.createdAt.getTime() + at.getTime() - since.getTime()) })
    }
  }
  // What spent the service's keys: every run that started, and one the model's provider blocked while it was writing
  const spent: Prisma.RunWhereInput = {
    trigger: RUN_TRIGGER.Test,
    OR: [{ state: { not: RUN_STATE.Skipped } }, { skipReason: SKIP_REASON.ProviderBlocked }]
  }
  const used = await database.run.count({ where: counted })
  const user = await inDay(counted, limits.perUserADay)
  const started = await inDay({ ...spent, userId }, limits.startedPerUserADay)
  // The later of the two, as the user waits for both
  const userOpensAt = [user.opensAt, started.opensAt].filter((at) => at !== undefined).sort((a, b) => +b - +a)[0]
  // What is left of the service's runs of a day, a part of which is kept for those who have seen no post yet
  const shown = await database.run.findMany({
    where: { userId, trigger: RUN_TRIGGER.Test, state: RUN_STATE.Previewed },
    select: { id: true }
  })
  const seen =
    shown.length === 0
      ? null
      : await database.writtenPost.findFirst({
          where: { runId: { in: shown.map(({ id }) => id) } },
          select: { runId: true }
        })
  const service = await inDay(spent, seen === null ? limits.serviceADay : limits.serviceADay - limits.keptForNewcomers)
  // The wider runs are counted as their searches are paid: every one that started, failed or not, so that none passes the credits
  const wider = { ...spent, wider: true }
  const [widerUsed, widerToday] = await Promise.all([
    database.run.count({ where: { ...wider, userId } }),
    database.run.count({ where: { ...wider, createdAt: { gt: since } } })
  ])
  return {
    used,
    today: user.count,
    ...(userOpensAt && { userOpensAt }),
    ...(service.opensAt && { serviceOpensAt: service.opensAt }),
    widerLeft: widerToday >= limits.widerADay ? 0 : Math.max(limits.widerPerUser - widerUsed, 0)
  }
}

/**
 * When the next test run of an address opens, while its runs of the rolling 24 hours are used up. Every run that was started counts, one whose
 * topics were then refused too, so that many accounts of one address spend no more judgements than runs; an address's row is gone after its day.
 */
async function addressOpensAt(
  transaction: Prisma.TransactionClient,
  addressHash: string,
  at: Date,
  limit: number
): Promise<Date | undefined> {
  const since = rollingWindowStart(at)
  await transaction.testRunAddress.deleteMany({ where: { at: { lte: since } } })
  const rows = await transaction.testRunAddress.findMany({
    where: { addressHash },
    orderBy: { at: 'desc' },
    take: limit,
    select: { at: true }
  })
  const oldest = rows.at(limit - 1)
  return oldest && new Date(oldest.at.getTime() + at.getTime() - since.getTime())
}

/** Why a test run does not start, or nothing: counted under the user's lock and a lock of the service's test runs, so that none passes a limit. */
async function testRefusal(
  transaction: Prisma.TransactionClient,
  userId: string,
  { at, testLimits, addressHash }: StartRequest
): Promise<StartOutcome | null> {
  await transaction.$executeRaw`select pg_advisory_xact_lock(hashtext('quaerentor:test-runs'))`
  const usage = await testUsageOf(transaction, userId, at, testLimits)
  if (usage.used >= testLimits.perUser) return { refused: RUN_FAILURE.TestRunsUsed }
  if (usage.userOpensAt) return { refused: RUN_FAILURE.TestRunsToday, opensAt: usage.userOpensAt }
  if (usage.serviceOpensAt) return { refused: RUN_FAILURE.TestServiceFull, opensAt: usage.serviceOpensAt }
  if (addressHash === undefined) return null
  const opensAt = await addressOpensAt(transaction, addressHash, at, testLimits.perAddressADay)
  return opensAt ? { refused: RUN_FAILURE.TestAddressUsed, opensAt } : null
}

/**
 * The version number of the settings a run took from the draft: one below 0 (a save never makes one), the same as an earlier run's where
 * they are the same settings, else the next lower. The bot's row is locked by the caller, so that two runs never take the same number.
 */
async function snapshotOf(
  transaction: Prisma.TransactionClient,
  botId: string,
  configuration: unknown,
  at: Date,
  authorUserId?: string
): Promise<number> {
  const newest = await transaction.botVersion.findFirst({
    where: { botId, version: { lt: 0 } },
    orderBy: { version: 'asc' }
  })
  const plain: unknown = JSON.parse(JSON.stringify(configuration))
  if (newest !== null && isDeepStrictEqual(newest.configuration, plain)) return newest.version
  const version = (newest?.version ?? 0) - 1
  // The one who took the settings from the draft first is its author, as a save names its author (task 22.5)
  await transaction.botVersion.create({
    data: { botId, version, configuration: json(plain), createdAt: at, authorUserId: authorUserId ?? null }
  })
  return version
}

/** How many times the start of a run is made again when its bot was handed over meanwhile. */
const MOST_STARTS = 3
/** The most runs whose items the watch of a bot's finds reads, the newest: enough for an average of its week. */
const FOUND_RUNS_READ = 500
const OWNER_MOVED = Symbol('owner-moved')

export class PrismaRunRepository implements RunRepository {
  constructor(
    private readonly database: Database,
    /** The readers of a bot, which let a run start for a digest whose owner's own chat is off (task 27.2). */
    private readonly readers: ReaderFeed = NO_READERS
  ) {}

  async start(request: StartRequest): Promise<StartOutcome> {
    // A bot handed over between the read of its user and the hold of its row has another user than the one whose row was held: the start is made again (task 22.6)
    for (let attempt = 0; attempt < MOST_STARTS; attempt++) {
      // Read before the transaction opens, which holds the rows of the user and the bot: no second connection is asked for inside it
      const outcome = await this.startOnce(request, await this.hasReaders(request))
      if (outcome !== OWNER_MOVED) return outcome
    }
    throw new Error('The bot kept changing hands while a run was started')
  }

  /** Whether the readers of the bot, whom its owner may have now, get what a run that publishes for good writes (task 27.2). */
  private async hasReaders({ botId, trigger }: StartRequest): Promise<boolean> {
    if (!RUNS_FOR_LIVE_CHANNELS.includes(trigger)) return false
    const bot = await this.database.bot.findUnique({ where: { id: botId }, select: { userId: true } })
    return bot !== null && (await this.readers.audienceOf(botId, bot.userId)).readers.length > 0
  }

  private startOnce(request: StartRequest, readers: boolean): Promise<StartOutcome | typeof OWNER_MOVED> {
    const { runId, botId, trigger, at, limitOf, windowOf } = request
    return this.database.$transaction(async (transaction) => {
      const owner = await transaction.bot.findUnique({ where: { id: botId }, select: { userId: true } })
      if (owner === null) return { refused: RUN_FAILURE.NotFound }
      // Record 0002, rule 1: the user's row, then the bot's, always in that order; the lock lasts for the count and the insert
      await transaction.$queryRaw`select id from users where id = ${owner.userId}::uuid for update`
      await transaction.$queryRaw`select id from bots where id = ${botId}::uuid for update`
      const bot = await transaction.bot.findUniqueOrThrow({ where: { id: botId } })
      if (bot.userId !== owner.userId) return OWNER_MOVED
      if (bot.deletedAt !== null) return { refused: RUN_FAILURE.NotFound }
      const user = await transaction.user.findUniqueOrThrow({
        where: { id: bot.userId },
        select: { access: true, deletion: { select: { userId: true } } }
      })
      if (user.access === USER_ACCESS.Blocked) return { refused: RUN_FAILURE.Blocked }
      if (user.deletion !== null) return { refused: RUN_FAILURE.Deleting }
      // A pause stops the schedule alone: a run by hand and a preview start on a paused bot, which stays paused
      if (trigger === RUN_TRIGGER.Scheduled && bot.state !== BOT_STATE.Active) return { refused: RUN_FAILURE.Paused }
      const base = {
        id: runId,
        botId,
        userId: bot.userId,
        botVersion: bot.version,
        runnerGroup: bot.runnerGroup,
        trigger,
        byAdmin: request.byAdmin === true,
        startedBy: request.startedBy ?? null,
        ...(trigger === RUN_TRIGGER.ChannelTest &&
          request.destinationId !== undefined && { destinationId: request.destinationId }),
        stages: json(WAITING_STAGES),
        createdAt: at,
        updatedAt: at
      }
      const live = await transaction.botVersion.findUniqueOrThrow({
        where: { botId_version: { botId, version: bot.version } },
        select: { configuration: true }
      })
      // A test of the draft takes its settings over the bot's channels, where the bot has a draft (task 21.15)
      const stored = request.draft === true ? await transaction.botDraft.findUnique({ where: { botId } }) : null
      const version = {
        configuration:
          stored === null ? live.configuration : draftOverLiveOf(botId, live.configuration, stored.configuration)
      }
      // A run that publishes for good has a live destination to publish to, or it would spend the key and take items for nobody
      if (
        RUNS_FOR_LIVE_CHANNELS.includes(trigger) &&
        hasNoneLive(version.configuration) &&
        !(readers && hasOffDigest(version.configuration))
      )
        return { refused: RUN_FAILURE.NoLiveChannel }
      if (trigger === RUN_TRIGGER.ChannelTest) {
        const target = destinationsOf(version.configuration).find(({ id }) => id === request.destinationId)
        if (target === undefined) return { refused: RUN_FAILURE.NotFound }
        if (target.mode === DESTINATION_MODE.Off) return { refused: RUN_FAILURE.ChannelOff }
      }
      const skip = async (reason: SkipReason, refused: RunFailure): Promise<StartOutcome> => {
        const row = await transaction.run.create({ data: { ...base, state: RUN_STATE.Skipped, skipReason: reason } })
        return { refused, run: storedRunOf(row) }
      }
      const unfinished = await transaction.run.findFirst({
        where: { botId, state: { in: UNFINISHED } },
        select: { trigger: true }
      })
      if (unfinished !== null) {
        const preview = (UNPUBLISHED_TRIGGERS as readonly string[]).includes(unfinished.trigger)
        return skip(SKIP_REASON.Running, preview ? RUN_FAILURE.Previewing : RUN_FAILURE.Running)
      }
      let wider = false
      if (trigger === RUN_TRIGGER.Test) {
        const refused = await testRefusal(transaction, bot.userId, request)
        if (refused !== null) return refused
        // Under the lock of the test runs that the refusal took, so that two starts never pass the wider runs' limit
        wider =
          request.wider === true && (await testUsageOf(transaction, bot.userId, at, request.testLimits)).widerLeft > 0
      }
      const counted =
        trigger === RUN_TRIGGER.Test
          ? 0
          : await transaction.run.count({
              where: {
                userId: bot.userId,
                // A test run is not one of the plan's runs: it has limits of its own (record 0013)
                trigger: { not: RUN_TRIGGER.Test },
                state: { not: RUN_STATE.Skipped },
                createdAt: { gt: rollingWindowStart(at) }
              }
            })
      if (trigger !== RUN_TRIGGER.Test && reached(counted, await limitOf(bot.userId)))
        return skip(SKIP_REASON.Limit, RUN_FAILURE.Limit)
      const last = await transaction.run.findFirst({
        // A preview covers no window: the next run looks at the same items again
        // The window of a post dropped with its items freed is not covered: a later run looks at it again (task 24.4)
        where: {
          botId,
          state: { in: COVERED },
          trigger: { notIn: [...UNPUBLISHED_TRIGGERS] },
          NOT: { review: { is: { itemsFreed: true } } }
        },
        orderBy: { createdAt: 'desc' },
        select: { windowTo: true }
      })
      const window = windowOf(
        last?.windowTo ?? null,
        (version.configuration as { lookBackHours: number }).lookBackHours
      )
      // What the run takes of the draft is kept as a version of its own, which the draft's later changes leave as it was
      const botVersion =
        stored === null
          ? base.botVersion
          : await snapshotOf(transaction, botId, version.configuration, at, request.startedBy)
      const row = await transaction.run.create({
        data: { ...base, botVersion, wider, state: RUN_STATE.Queued, windowFrom: window.from, windowTo: window.to }
      })
      if (trigger === RUN_TRIGGER.Test && request.addressHash !== undefined) {
        await transaction.testRunAddress.create({ data: { runId, addressHash: request.addressHash, at } })
      }
      return { run: storedRunOf(row) }
    })
  }

  testUsage(userId: string, at: Date, limits: TestRunLimits): Promise<TestUsage> {
    return testUsageOf(this.database, userId, at, limits)
  }

  async lookBackTo(runId: string, from: Date): Promise<void> {
    await this.database.run.updateMany({ where: { id: runId, state: RUN_STATE.Searching }, data: { windowFrom: from } })
  }

  async find(runId: string): Promise<StoredRun | null> {
    const row = await this.database.run.findUnique({ where: { id: runId }, include: WITH_REVIEW })
    return row && storedRunOf(row)
  }

  async unfinishedBefore(before: Date): Promise<StoredRun[]> {
    const rows = await this.database.run.findMany({
      where: { state: { in: UNFINISHED }, updatedAt: { lt: before } },
      orderBy: { createdAt: 'asc' },
      include: WITH_REVIEW
    })
    return rows.map(storedRunOf)
  }

  async list(botId: string, limit: number): Promise<StoredRun[]> {
    const rows = await this.database.run.findMany({
      where: { botId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: WITH_REVIEW
    })
    // The runs that a delivery reached a channel for: a run imported from 0.1.1 has none (I-159)
    const sent = await this.database.delivery.findMany({
      where: { runId: { in: rows.map(({ id }) => id) }, deliveredAt: { not: null } },
      distinct: ['runId'],
      select: { runId: true }
    })
    const delivered = new Set(sent.map(({ runId }) => runId))
    return rows.map((row) => ({ ...storedRunOf(row), ...(delivered.has(row.id) && { delivered: true as const }) }))
  }

  async move(
    runId: string,
    change: {
      from: readonly RunState[]
      to: RunState
      stage: RunStage
      record: StageRecord
      at: Date
      attempts?: number
      skipReason?: SkipReason
      review?: NewReview
    }
  ): Promise<StoredRun | null> {
    return this.database.$transaction(async (transaction) => {
      const row = await transaction.run.findUniqueOrThrow({ where: { id: runId }, select: { stages: true } })
      const stages = json({ ...(row.stages as unknown as Stages), [change.stage]: change.record })
      const { count } = await transaction.run.updateMany({
        where: {
          id: runId,
          state: { in: [...change.from] },
          ...(change.attempts !== undefined && {
            stages: { path: [change.stage, 'attempts'], equals: change.attempts }
          })
        },
        data: {
          state: change.to,
          stages,
          updatedAt: change.at,
          ...(change.skipReason && { skipReason: change.skipReason })
        }
      })
      if (count === 0) return null
      if (change.review !== undefined) {
        const { review } = change
        const row = await transaction.run.findUniqueOrThrow({ where: { id: runId }, select: { userId: true } })
        await transaction.runReview.create({
          data: {
            runId,
            userId: row.userId,
            state: REVIEW_STATE.Waiting,
            expiresAt: review.expiresAt ?? null,
            waitHours: review.waitHours,
            atEnd: review.atEnd,
            freeItems: review.freeItems,
            remindAt: review.remindAt ?? null,
            createdAt: change.at
          }
        })
      }
      return storedRunOf(await transaction.run.findUniqueOrThrow({ where: { id: runId }, include: WITH_REVIEW }))
    })
  }

  decideReview(runId: string, decision: ReviewDecision): Promise<StoredRun | null> {
    const { at } = decision
    const published = decision.outcome === 'publish' || decision.outcome === 'publish-at-end'
    const byWait = decision.outcome === 'publish-at-end' || decision.outcome === 'expire'
    const state = published
      ? REVIEW_STATE.Published
      : decision.outcome === 'expire'
        ? REVIEW_STATE.Expired
        : REVIEW_STATE.Discarded
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.runReview.updateMany({
        where: {
          runId,
          state: REVIEW_STATE.Waiting,
          // A person decides while the post waits, the wait when its time is up: a post is decided once, by whichever comes first
          ...(byWait ? { expiresAt: { lte: at } } : { OR: [{ expiresAt: null }, { expiresAt: { gt: at } }] })
        },
        data: {
          state,
          decidedAt: at,
          ...('by' in decision && { decidedBy: decision.by }),
          ...(decision.outcome === 'publish' && { edited: decision.edited, edits: json(decision.edits) })
        }
      })
      if (count === 0) return null
      // A published post goes on as a run does between its writing and its publishing; a post dropped ends here
      const to = published ? RUN_STATE.Writing : decision.outcome === 'expire' ? RUN_STATE.Expired : RUN_STATE.Discarded
      await transaction.run.updateMany({
        where: { id: runId, state: RUN_STATE.AwaitingReview },
        data: { state: to, updatedAt: at }
      })
      if (!published) await this.freeItemsOf(transaction, runId, at)
      return storedRunOf(await transaction.run.findUniqueOrThrow({ where: { id: runId }, include: WITH_REVIEW }))
    })
  }

  /** Frees the items of a dropped post when its rules say so: a later run may take them again. Within the transaction that dropped it. */
  private async freeItemsOf(transaction: Prisma.TransactionClient, runId: string, at: Date): Promise<void> {
    const { count } = await transaction.runReview.updateMany({
      where: { runId, freeItems: true, atEnd: REVIEW_AT_END.Drop },
      data: { itemsFreed: true }
    })
    if (count > 0) await transaction.item.updateMany({ where: { runId, freedAt: null }, data: { freedAt: at } })
  }

  async dueReviews(at: Date, limit: number): Promise<StoredRun[]> {
    const rows = await this.database.run.findMany({
      where: { review: { is: { state: REVIEW_STATE.Waiting, expiresAt: { lte: at } } } },
      orderBy: { review: { expiresAt: 'asc' } },
      take: limit,
      include: WITH_REVIEW
    })
    return rows.map(storedRunOf)
  }

  async claimReminders(at: Date, limit: number): Promise<StoredRun[]> {
    const due = await this.database.runReview.findMany({
      where: { state: REVIEW_STATE.Waiting, expiresAt: null, remindedAt: null, remindAt: { lte: at } },
      orderBy: { remindAt: 'asc' },
      take: limit,
      select: { runId: true }
    })
    const claimed: StoredRun[] = []
    for (const { runId } of due) {
      const { count } = await this.database.runReview.updateMany({
        where: { runId, state: REVIEW_STATE.Waiting, remindedAt: null },
        data: { remindedAt: at }
      })
      if (count === 0) continue
      const run = await this.find(runId)
      if (run !== null) claimed.push(run)
    }
    return claimed
  }

  async isBlocked(userId: string): Promise<boolean> {
    return (await this.database.user.count({ where: { id: userId, access: USER_ACCESS.Blocked } })) > 0
  }

  async newestScheduledStates(botId: string, count: number): Promise<RunState[]> {
    const rows = await this.database.run.findMany({
      where: { botId, trigger: RUN_TRIGGER.Scheduled, state: { not: RUN_STATE.Skipped } },
      orderBy: { createdAt: 'desc' },
      take: count,
      select: { state: true }
    })
    return rows.map((row) => row.state as RunState)
  }

  async foundOfScheduledRuns(botId: string, since: Date): Promise<number[]> {
    const rows = await this.database.$queryRaw<{ found: number }[]>`
      select (select count(*)::int from run_candidates where run_candidates.run_id = runs.id) as found
      from runs
      where runs.bot_id = ${botId}::uuid and runs.trigger = ${RUN_TRIGGER.Scheduled} and runs.created_at >= ${since}
        and runs.stages -> ${STAGE.Search} ->> 'state' = ${STAGE_STATE.Done}
      order by runs.created_at desc
      limit ${FOUND_RUNS_READ}`
    return rows.map(({ found }) => found)
  }

  async replaceCandidates(runId: string, candidates: readonly CandidateRecord[]): Promise<void> {
    await this.database.$transaction([
      this.database.runCandidate.deleteMany({ where: { runId } }),
      this.database.runCandidate.createMany({
        data: candidates.map(({ partId, foundBy, ...candidate }, position) => ({
          ...candidate,
          runId,
          position,
          partId: partId ?? null,
          foundBy: [...foundBy]
        }))
      })
    ])
  }

  async candidatesOf(runId: string): Promise<JudgedCandidateRecord[]> {
    const rows = await this.database.runCandidate.findMany({ where: { runId }, orderBy: { position: 'asc' } })
    return rows.map(candidateOf)
  }

  async judgeCandidates(runId: string, judged: readonly JudgedCandidate[]): Promise<void> {
    // One update for the candidates of one judgement, so that a run of hundreds costs a few
    const groups = new Map<string, { readonly of: JudgedCandidate; readonly positions: number[] }>()
    for (const one of judged) {
      const { fate, keptIn, importance, excludedGroup } = one
      const key = JSON.stringify([fate, keptIn?.topicId, keptIn?.partId, importance, excludedGroup])
      const group = groups.get(key) ?? { of: one, positions: [] }
      group.positions.push(one.position)
      groups.set(key, group)
    }
    await this.database.$transaction(
      [...groups.values()].map(({ of: { fate, keptIn, importance, excludedGroup }, positions }) =>
        this.database.runCandidate.updateMany({
          where: { runId, position: { in: positions } },
          data: {
            fate,
            keptTopicId: keptIn?.topicId ?? null,
            keptPartId: keptIn?.partId ?? null,
            importance: importance ?? null,
            excludedGroup: excludedGroup ?? null
          }
        })
      )
    )
  }

  async deleteCandidatesBefore(cutoff: Date): Promise<number> {
    const { count } = await this.database.runCandidate.deleteMany({
      where: { run: { createdAt: { lt: cutoff }, state: { in: [...FINISHED_RUN_STATES] } } }
    })
    return count
  }

  async keptHosts(botId: string): Promise<KeptHost[]> {
    const rows = await this.database.runCandidate.groupBy({
      by: ['source', 'runId', 'keptTopicId', 'keptPartId'],
      where: { run: { botId, trigger: { notIn: [...UNPUBLISHED_TRIGGERS] } }, fate: { in: [...KEPT_FATES] } }
    })
    const byHost = new Map<string, { runIds: Set<string>; topics: Set<string> }>()
    for (const { source, runId, keptTopicId, keptPartId } of rows) {
      const kept = byHost.get(source) ?? { runIds: new Set<string>(), topics: new Set<string>() }
      kept.runIds.add(runId)
      if (keptTopicId !== null) kept.topics.add(keptPartId === null ? keptTopicId : `${keptTopicId}/${keptPartId}`)
      byHost.set(source, kept)
    }
    return [...byHost].map(([host, { runIds, topics }]) => ({ host, runIds: [...runIds], topics: [...topics].sort() }))
  }
}
