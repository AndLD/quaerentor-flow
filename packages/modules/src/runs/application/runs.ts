import {
  LIBRARY_TASK,
  type Limit,
  libraryQueue,
  TRY_SETTINGS,
  type TrySettings,
  stageQueue,
  testPostQueue
} from '@quaerentor/contracts'
import {
  type Clock,
  failed,
  failureKindOf,
  INCIDENT_SOURCE,
  type IncidentReporter,
  NO_INCIDENTS,
  type OwnFault,
  type JobQueue,
  type Result,
  DEFAULT_REVIEW_RULES,
  reviewWaitEnds,
  type ReviewRules,
  RUN_STATE,
  RUN_TRIGGER,
  type RunStage,
  type RunState,
  type RunTrigger,
  SKIP_REASON,
  type SkipReason,
  STAGE,
  STAGE_STATE,
  succeeded,
  NOTIFICATION_KIND,
  type NotificationKind,
  type Notifier,
  publishes
} from '@quaerentor/kernel'
import { actorOf } from '../../bot-access/index.js'
import type { BotOwner, Bots } from '../../bots/index.js'
import {
  failedInARow,
  FINAL_STATES,
  NEXT_STAGE,
  STAGE_FLOW,
  STAGE_RETRY,
  type StageRecord
} from '../domain/run-flow.js'
import { DEFAULT_TEST_RUN_LIMITS, type TestRunLimits, type TestUsage, testWindow } from '../domain/test-runs.js'
import { nextTimeWindow } from '../domain/time-window.js'
import { FOUND_WATCH, foundAlarmOf } from '../domain/found-watch.js'
import type { CandidateRecord, JudgedCandidate, JudgedCandidateRecord, KeptHost } from './candidate-record.js'
import type { NewReview, ReviewDecision, RunRepository, StartOutcome } from './run-repository.js'
import { RUN_FAILURE, type RunFailure, type StoredRun } from './stored-run.js'

/** The limits of the test mode as they are now: those an admin set, else the configuration's, else the service's. */
export const testLimitsOf = async ({ testRuns, storedTestLimits }: RunSettings): Promise<TestRunLimits> =>
  (await storedTestLimits?.()) ?? testRuns ?? DEFAULT_TEST_RUN_LIMITS

/** The numbers of the runs, which are configuration; the limit of the runs of 24 hours is the user's plan's. */
export interface RunSettings {
  /** A bot whose scheduled runs failed this many times in a row is paused. */
  readonly pauseAfterFailures: number
  /** The limits of the test mode's runs; the service's defaults when none is set. */
  readonly testRuns?: TestRunLimits
  /** The limits an admin set, which take the place of the configuration's; nothing while none is set (task 21.7). */
  readonly storedTestLimits?: () => Promise<TestRunLimits | undefined>
  /**
   * The age in days past which the records of a finished run's candidates are deleted (I-116); none while the clean-up is off, which is the
   * default. The records are what the search hands to the writing stage, so no setting stops a run from recording them.
   */
  readonly candidatesCleanupDays?: number
}

/** The limit of a user's runs, as the runs read it (the plans module's `UserLimits`). */
export interface RunLimits {
  /** The most runs of a user's bots in the rolling 24 hours, the scheduled, the manual and the previews together. */
  runsPer24Hours(userId: string): Promise<Limit>
}

/** A day, which the age of the clean-up of the candidates counts in. */
const DAY_MS = 24 * 60 * 60 * 1000

/** The name of the runs of 24 hours being used up, which goes on until a run starts again. */
const RUNS_USED_UP = 'runs-used-up'

/** A run's id: anything else names no run, and the store is not asked. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The runs that may take the draft of a bot's settings (task 21.15): the tries of it. A scheduled run and "run now" never do. */
const TAKES_DRAFT: readonly RunTrigger[] = [RUN_TRIGGER.Test, RUN_TRIGGER.Preview, RUN_TRIGGER.ChannelTest]

/** The most characters of a failure's reason that a notification carries; the run's page shows it whole. */
const REASON_SHOWN = 300

/** The newest runs a bot's list shows. */
const LISTED_RUNS = 50

/** What a run's end tells its user; a preview or a test run ends in none of them, and a writing with nothing to publish tells nothing. */
const KIND_OF_END: Partial<Record<RunState, NotificationKind>> = {
  [RUN_STATE.Published]: NOTIFICATION_KIND.PostPublished,
  [RUN_STATE.NotDelivered]: NOTIFICATION_KIND.PostNotDelivered
}

/** Why a test run did not start, and when the limit that refused it opens again. */
export interface TestRefusal {
  readonly failure: RunFailure
  readonly opensAt?: Date
}

/** Why a run did not start, and the skipped run that the refusal left among the bot's runs, where it left one. */
export interface RunRefusal {
  readonly failure: RunFailure
  readonly skippedRunId?: string
}

const failureOf = (result: Result<StoredRun, RunRefusal>): Result<StoredRun, RunFailure> =>
  result.ok ? result : failed(result.error.failure)

/**
 * What failed a run, for its incident (task 18.3): a run that broke off, or the error of a stage by its class, and the user's own fault, which
 * makes none. Never a reason's text, which may hold what a user wrote.
 */
export interface RunFailureCause {
  readonly source: typeof INCIDENT_SOURCE.Run | typeof INCIDENT_SOURCE.Stage
  readonly kind: string
  readonly ownFault?: OwnFault
}

/** The cause of a stage's failure by its error: the error's class, and the user's own fault when the stage found one. */
export const stageFailureOf = (error: unknown, ownFault?: OwnFault): RunFailureCause => ({
  source: INCIDENT_SOURCE.Stage,
  kind: failureKindOf(error),
  ...(ownFault !== undefined && { ownFault })
})

/** A failure of a stage that its caller named no cause of. */
const UNNAMED_FAILURE: RunFailureCause = { source: INCIDENT_SOURCE.Stage, kind: 'StageFailed' }

const DAY_OF_WATCH_MS = 24 * 60 * 60 * 1000

/** The token of `Runs` among the providers. */
export const RUNS = Symbol('Runs')

/**
 * The facade of the runs module: a run is started by a schedule's tick or a user's request in record 0002's transaction, then moved through
 * its stages by the runner, each stage's job sent to its group's queue when the stage before it ends.
 */
export class Runs {
  constructor(
    private readonly repository: RunRepository,
    private readonly bots: Bots,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly settings: RunSettings,
    private readonly limits: RunLimits,
    private readonly notifier: Notifier,
    private readonly incidents: IncidentReporter = NO_INCIDENTS
  ) {}

  /** A user's "run now": refused with its reason when the bot is paused, running, or its user's runs are used up. */
  async runNow(owner: BotOwner, botId: string): Promise<Result<StoredRun, RunFailure>> {
    return failureOf(await this.manualStart(owner, botId))
  }

  /** An admin's "run now": refused as the owner's is, and a refusal that kept a skipped run among the bot's runs names it (I-132). */
  runNowByAdmin(owner: BotOwner, botId: string): Promise<Result<StoredRun, RunRefusal>> {
    return this.manualStart(owner, botId, true)
  }

  /** A user's preview: a run that stops before the publishing stage, and is refused as "run now" is. */
  async preview(
    owner: BotOwner,
    botId: string,
    settings: TrySettings = TRY_SETTINGS.Draft
  ): Promise<Result<StoredRun, RunFailure>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed(RUN_FAILURE.NotFound)
    return failureOf(await this.start(botId, RUN_TRIGGER.Preview, undefined, undefined, settings, actorOf(owner)))
  }

  /**
   * A post to one channel of a bot that is not off (task 21.14): a run on the user's own key that writes the channel's post and sends it
   * there, takes no item, and counts among the plan's runs as a preview does.
   */
  async testChannel(
    owner: BotOwner,
    botId: string,
    destinationId: string,
    settings: TrySettings = TRY_SETTINGS.Draft
  ): Promise<Result<StoredRun, RunFailure>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed(RUN_FAILURE.NotFound)
    return failureOf(
      await this.start(botId, RUN_TRIGGER.ChannelTest, undefined, destinationId, settings, actorOf(owner))
    )
  }

  /**
   * A test run (record 0013): a run that stops before the publishing stage, made on the service's keys, with limits of its own. Who may have
   * one is the test mode's to judge, before this.
   */
  async test(
    owner: BotOwner,
    botId: string,
    addressHash?: string,
    wider?: true,
    settings: TrySettings = TRY_SETTINGS.Draft
  ): Promise<Result<StoredRun, TestRefusal>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed({ failure: RUN_FAILURE.NotFound })
    const outcome = await this.startOf(botId, RUN_TRIGGER.Test, {
      addressHash,
      wider,
      settings,
      startedBy: actorOf(owner)
    })
    if ('refused' in outcome) {
      return failed({ failure: outcome.refused, ...(outcome.opensAt && { opensAt: outcome.opensAt }) })
    }
    await this.sendStage(outcome.run, STAGE.Search)
    return succeeded(outcome.run)
  }

  /** What the limits of the test runs have left for a user. */
  testUsage(userId: string): Promise<TestUsage> {
    return this.testLimits().then((limits) => this.repository.testUsage(userId, this.clock.now(), limits))
  }

  /** The limits of the test mode as they are now. */
  testLimits(): Promise<TestRunLimits> {
    return testLimitsOf(this.settings)
  }

  /** Makes a test run look `from` further back, while it searches; the run with its new window. */
  async lookBack(run: StoredRun, from: Date): Promise<StoredRun> {
    await this.repository.lookBackTo(run.id, from)
    return { ...run, ...(run.timeWindow && { timeWindow: { ...run.timeWindow, from } }) }
  }

  /** A schedule's tick: a refusal is recorded on a skipped run, and nothing more. */
  async startScheduled(botId: string): Promise<void> {
    await this.start(botId, RUN_TRIGGER.Scheduled)
  }

  /** A bot's newest runs. */
  async list(owner: BotOwner, botId: string): Promise<Result<StoredRun[], typeof RUN_FAILURE.NotFound>> {
    const bot = await this.bots.read(owner, botId)
    return bot.ok ? succeeded(await this.repository.list(botId, LISTED_RUNS)) : failed(RUN_FAILURE.NotFound)
  }

  /**
   * Begins a stage of a run, or tries it again: the run with the configuration it took, or nothing when the stage is not the run's to do
   * now (a job delivered again after its stage ended, or a run another worker moved) and the job ends without harm.
   */
  async begin(runId: string, stage: RunStage): Promise<StoredRun | null> {
    const run = await this.repository.find(runId)
    const { before, during } = STAGE_FLOW[stage]
    const again =
      run?.state === during &&
      run.stages[stage].state === STAGE_STATE.Running &&
      run.stages[stage].resendJob === undefined
    if (run === null || (run.state !== before && !again)) return null
    // A run queued before its user was blocked ends here, so that it publishes nothing (I-66)
    if (await this.repository.isBlocked(run.userId)) return this.skipBlocked(run, stage)
    return this.repository.move(runId, {
      from: [before, during],
      to: during,
      stage,
      record: {
        state: STAGE_STATE.Running,
        attempts: run.stages[stage].attempts + 1,
        startedAt: this.clock.now().toISOString()
      },
      at: this.clock.now(),
      attempts: run.stages[stage].attempts
    })
  }

  /**
   * Ends a stage: the run goes on to the next stage's queue, or ends in `final` (a state the stage may end a run in). The end of the writing,
   * when what the run kept is known, is told to the library, which finds the outlets of the bot's items (I-43). With `attempts`, only a stage
   * that was tried no more since is ended.
   */
  async complete(
    runId: string,
    stage: RunStage,
    final?: RunState,
    attempts?: number,
    reviewRules: ReviewRules = DEFAULT_REVIEW_RULES
  ): Promise<boolean> {
    const next = NEXT_STAGE[stage]
    const ending = final !== undefined && FINAL_STATES[stage].includes(final) ? final : null
    if (ending === null && next === null)
      throw new Error(`The ${stage} stage ends a run in ${FINAL_STATES[stage].join(' or ')}`)
    const to = ending ?? STAGE_FLOW[stage].during
    // A post that waits for review waits by the rules of the bot's configuration it was written under (task 24.4)
    const review = ending === RUN_STATE.AwaitingReview ? this.newReview(reviewRules) : undefined
    const run = await this.finishStage(runId, stage, to, STAGE_STATE.Done, undefined, attempts, review)
    if (run !== null && ending === null && next !== null) await this.sendStage(run, next)
    // The items of a preview or a test run are not the bot's: they count in nothing, so no outlet is looked for in them
    if (run !== null && stage === STAGE.Writing && publishes(run.trigger)) {
      await this.queue.send(libraryQueue, { task: LIBRARY_TASK.FindOutlets, runId }, { id: `outlets-${runId}` })
    }
    // A test run's post goes to the private chat too, when one is joined (record 0013)
    if (run?.trigger === RUN_TRIGGER.Test && ending === RUN_STATE.Previewed) await this.sendTestPost(run)
    // What a channel test sends tells no one: its user pressed it and sees the run's page
    const kind = ending === null || run?.trigger === RUN_TRIGGER.ChannelTest ? undefined : KIND_OF_END[ending]
    if (run !== null && kind !== undefined) await this.tellOf(run, kind)
    // A post that waits for review is told to its user, with until when and the way to it; the post's text is in none of the messages
    if (run !== null && ending === RUN_STATE.AwaitingReview && run.review !== undefined) {
      await this.tellOf(
        run,
        NOTIFICATION_KIND.PostAwaitsReview,
        undefined,
        run.review.expiresAt === undefined
          ? {}
          : { until: run.review.expiresAt.toISOString(), waitHours: String(run.review.waitHours) }
      )
    }
    return run !== null
  }

  /**
   * Fails a run at a stage with the reason; a bot whose scheduled runs keep failing is paused. With `attempts`, only a stage that was tried no
   * more since. The failure is an incident of its cause (task 18.3), unless the user's own setup caused it.
   */
  async fail(
    runId: string,
    stage: RunStage,
    error: string,
    attempts?: number,
    cause: RunFailureCause = UNNAMED_FAILURE
  ): Promise<void> {
    const run = await this.finishStage(runId, stage, RUN_STATE.Failed, STAGE_STATE.Failed, error, attempts)
    const scheduled = run !== null && publishes(run.trigger) && run.trigger === RUN_TRIGGER.Scheduled
    // The bot that this failure pauses is told of by the chat's own kind, and the chat is not told of the incident as well (task 18.5)
    const pausing =
      scheduled &&
      failedInARow(
        await this.repository.newestScheduledStates(run.botId, this.settings.pauseAfterFailures),
        this.settings.pauseAfterFailures
      )
    if (run !== null && cause.ownFault === undefined) {
      this.incidents.report({
        source: cause.source,
        kind: cause.kind,
        place: stage,
        userId: run.userId,
        botId: run.botId,
        ...(pausing && { alarmed: true }),
        at: this.clock.now()
      })
    }
    if (run === null || !publishes(run.trigger)) return
    await this.tellOf(run, NOTIFICATION_KIND.RunFailed, undefined, { reason: error.slice(0, REASON_SHOWN) })
    if (!pausing) return
    await this.bots.pauseForFailures(run.botId)
    await this.tellOf(run, NOTIFICATION_KIND.BotPaused)
    await this.notifier.tellAdmins({
      kind: NOTIFICATION_KIND.RunsFailingInARow,
      params: { botId: run.botId, runId: run.id },
      key: `${NOTIFICATION_KIND.RunsFailingInARow}:${run.id}`
    })
  }

  /** Sends the job of a run's stage to its group's queue; a dead letter of that job is taken out, or the queue would drop the new one. */
  async sendStage({ id, runnerGroup }: Pick<StoredRun, 'id' | 'runnerGroup'>, stage: RunStage): Promise<void> {
    const queue = stageQueue(stage, runnerGroup)
    const jobId = `${id}-${stage}`
    await this.queue.dropDeadLetter(queue, jobId)
    await this.queue.send(queue, { runId: id }, { id: jobId, retry: STAGE_RETRY[stage] })
  }

  /**
   * Sends a test run's post to its user's private chat by the queue of its group. Each sending is a job of its own, as the queue drops one
   * with the id of a job it still holds: a press after the run's own sending, which found no chat, must send. The store takes a post once.
   */
  async sendTestPost({ id, runnerGroup }: Pick<StoredRun, 'id' | 'runnerGroup'>): Promise<void> {
    const jobId = `${id}-test-post-${String(this.clock.now().getTime())}`
    await this.queue.send(testPostQueue(runnerGroup), { runId: id }, { id: jobId })
  }

  /**
   * Publishes or discards the post of a run that waits for review, once: the run, or nothing when the post was decided or expired first. A
   * published post's run goes on to its publishing stage, which the caller sends.
   */
  decideReview(runId: string, decision: ReviewDecision): Promise<StoredRun | null> {
    return this.repository.decideReview(runId, decision)
  }

  /** The posts that wait whose time is up, oldest first: the wait ends each of them, by publishing it or dropping it (task 24.4). */
  dueReviews(limit: number): Promise<StoredRun[]> {
    return this.repository.dueReviews(this.clock.now(), limit)
  }

  /**
   * Reminds the users of the posts with no expiry that have waited as long as their bot's waiting time: one notice for a post, by the user's
   * channels (task 24.4). The claim of the reminder is one conditional update, so a post is claimed once however many workers run this; how many.
   */
  async remindReviews(limit: number): Promise<number> {
    const claimed = await this.repository.claimReminders(this.clock.now(), limit)
    for (const run of claimed)
      await this.tellOf(run, NOTIFICATION_KIND.PostAwaitsReview, 'reminder', { reminder: 'true' })
    return claimed.length
  }

  /** The runs that are not finished and have not moved since `before`. */
  unfinishedBefore(before: Date): Promise<StoredRun[]> {
    return this.repository.unfinishedBefore(before)
  }

  /** Tells the user that the language check left a destination's post out (the post rejected of Q21). */
  async rejected(runId: string, destinationId: string): Promise<void> {
    const run = await this.repository.find(runId)
    if (run === null || !publishes(run.trigger)) return
    await this.tellOf(run, NOTIFICATION_KIND.PostRejected, destinationId)
  }

  /** A run of a user's bot, or nothing when the run or the bot is not theirs. */
  async ofBot(owner: BotOwner, botId: string, runId: string): Promise<StoredRun | null> {
    const bot = await this.bots.read(owner, botId)
    const run = bot.ok && UUID.test(runId) ? await this.repository.find(runId) : null
    return run?.botId === botId ? run : null
  }

  /**
   * Begins a resend of a run that ended with its post published or not delivered: the run is publishing again while the resend works, so that
   * no second resend and no run of its bot works beside it. Nothing for a run in any other state. `jobId` names the resend's job, which the
   * queue may deliver again: that one goes on, another is refused.
   */
  async beginResend(runId: string, jobId: string): Promise<StoredRun | null> {
    const run = await this.repository.find(runId)
    if (run === null) return null
    const record = run.stages[STAGE.Publishing]
    const again = run.state === RUN_STATE.Publishing && record.resendJob === jobId
    if (!again && run.state !== RUN_STATE.Published && run.state !== RUN_STATE.NotDelivered) return null
    return this.repository.move(runId, {
      from: [run.state],
      to: RUN_STATE.Publishing,
      stage: STAGE.Publishing,
      record: {
        state: STAGE_STATE.Running,
        attempts: record.attempts + 1,
        startedAt: this.clock.now().toISOString(),
        resendJob: jobId,
        ...(record.postVersion !== undefined && { postVersion: record.postVersion }),
        ...(again && record.rewritten === true && { rewritten: true }),
        ...(again && record.refilled === true && { refilled: true })
      },
      at: this.clock.now(),
      attempts: record.attempts
    })
  }

  /** Records on a stage's record what the run's stage has done or gone without, while the stage holds the run. */
  async mark(run: StoredRun, stage: RunStage, done: Partial<StageRecord>): Promise<void> {
    const record = run.stages[stage]
    const { during } = STAGE_FLOW[stage]
    await this.repository.move(run.id, {
      from: [during],
      to: during,
      stage,
      record: { ...record, ...done },
      at: this.clock.now(),
      attempts: record.attempts
    })
  }

  /** Records what a run's search found, in order (0.1.0's records of the candidates). */
  recordCandidates(runId: string, candidates: readonly CandidateRecord[]): Promise<void> {
    return this.repository.replaceCandidates(runId, candidates)
  }

  /**
   * The watch of what a scheduled run found, once its search is done (task 18.3): runs in a row that found nothing, or items below the share of
   * the week's average, are an incident of the bot. The search stage calls it and lets nothing of it fail the run.
   */
  async watchFound(run: Pick<StoredRun, 'botId' | 'userId' | 'trigger'>): Promise<void> {
    if (run.trigger !== RUN_TRIGGER.Scheduled) return
    const now = this.clock.now()
    const since = new Date(now.getTime() - FOUND_WATCH.averageDays * DAY_OF_WATCH_MS)
    const alarm = foundAlarmOf(await this.repository.foundOfScheduledRuns(run.botId, since))
    if (alarm === null) return
    this.incidents.report({ ...alarm, place: STAGE.Search, userId: run.userId, botId: run.botId, at: now })
  }

  candidatesOf(runId: string): Promise<JudgedCandidateRecord[]> {
    return this.repository.candidatesOf(runId)
  }

  /** Sets what became of a run's candidates, as far as its writing stage judged them. */
  judgeCandidates(runId: string, judged: readonly JudgedCandidate[]): Promise<void> {
    return this.repository.judgeCandidates(runId, judged)
  }

  /** A run by its id, for the work of the runners that follows it. */
  find(runId: string): Promise<StoredRun | null> {
    return this.repository.find(runId)
  }

  /**
   * Deletes the records of the candidates of the finished runs that began more than the clean-up age ago (I-116): how many it deleted, none
   * while the clean-up is off. A run that is still at work keeps them, whatever its age.
   */
  async deleteOldCandidates(): Promise<number> {
    const days = this.settings.candidatesCleanupDays
    if (days === undefined) return 0
    return this.repository.deleteCandidatesBefore(new Date(this.clock.now().getTime() - days * DAY_MS))
  }

  /** The hosts whose items the selection kept in the recorded runs of a bot. */
  keptHosts(botId: string): Promise<KeptHost[]> {
    return this.repository.keptHosts(botId)
  }

  /** Ends a run whose user is blocked: skipped as for a paused bot, and none of its stages goes on. */
  private async skipBlocked(run: StoredRun, stage: RunStage): Promise<null> {
    await this.skip(run, stage, SKIP_REASON.Paused)
    return null
  }

  /**
   * Ends a run at a stage as skipped, with the reason: none of its stages goes on, and for a test run it counts against none of the test mode's
   * limits (record 0013). Nothing is told: the run's page says why.
   */
  async skip(run: StoredRun, stage: RunStage, reason: SkipReason): Promise<void> {
    await this.repository.move(run.id, {
      from: [STAGE_FLOW[stage].before, STAGE_FLOW[stage].during],
      to: RUN_STATE.Skipped,
      stage,
      record: run.stages[stage],
      at: this.clock.now(),
      skipReason: reason
    })
  }

  /** Tells the run's user of what became of it, once for each kind and `part` of a run. */
  private async tellOf(
    run: StoredRun,
    kind: NotificationKind,
    part?: string,
    more: Readonly<Record<string, string>> = {}
  ): Promise<void> {
    // A name that cannot be read leaves the notification without it: the run's end is recorded and must stand
    const botName = await this.bots.nameOf(run.userId, run.botId).catch(() => undefined)
    await this.notifier.tell(run.userId, {
      kind,
      params: { botId: run.botId, runId: run.id, ...(botName !== undefined && { botName }), ...more },
      key: [kind, run.id, part].filter(Boolean).join(':')
    })
  }

  private async startOf(
    botId: string,
    trigger: RunTrigger,
    {
      addressHash,
      byAdmin,
      wider,
      destinationId,
      settings,
      startedBy
    }: {
      addressHash?: string | undefined
      byAdmin?: true | undefined
      wider?: true | undefined
      destinationId?: string | undefined
      settings?: TrySettings | undefined
      startedBy?: string | undefined
    } = {}
  ): Promise<StartOutcome> {
    const at = this.clock.now()
    const testLimits = await this.testLimits()
    return this.repository.start({
      runId: this.newId(),
      botId,
      trigger,
      at,
      limitOf: (userId) => this.limits.runsPer24Hours(userId),
      testLimits,
      ...(addressHash !== undefined && { addressHash }),
      ...(byAdmin && { byAdmin }),
      ...(startedBy !== undefined && { startedBy }),
      ...(wider && { wider }),
      ...(destinationId !== undefined && { destinationId }),
      // Only a test, a preview and a channel test ask for the draft: a scheduled run and "run now" read the live settings
      ...(settings === TRY_SETTINGS.Draft && TAKES_DRAFT.includes(trigger) && { draft: true as const }),
      windowOf: (lastEnd, lookBackHours) =>
        trigger === RUN_TRIGGER.Test ? testWindow(at) : nextTimeWindow(lastEnd, at, lookBackHours)
    })
  }

  private async manualStart(owner: BotOwner, botId: string, byAdmin?: true): Promise<Result<StoredRun, RunRefusal>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed({ failure: RUN_FAILURE.NotFound })
    // An admin's run names no user: the admin is the audit log's, and the run says only that an admin asked
    return this.start(botId, RUN_TRIGGER.Manual, byAdmin, undefined, undefined, byAdmin ? undefined : actorOf(owner))
  }

  private async start(
    botId: string,
    trigger: RunTrigger,
    byAdmin?: true,
    destinationId?: string,
    settings?: TrySettings,
    startedBy?: string
  ): Promise<Result<StoredRun, RunRefusal>> {
    const outcome = await this.startOf(botId, trigger, { byAdmin, destinationId, settings, startedBy })
    if ('refused' in outcome) {
      if (outcome.refused === RUN_FAILURE.Limit && outcome.run !== undefined) {
        await this.notifier.tellOngoing(outcome.run.userId, RUNS_USED_UP, { kind: NOTIFICATION_KIND.RunsUsedUp })
      }
      return failed({ failure: outcome.refused, ...(outcome.run && { skippedRunId: outcome.run.id }) })
    }
    await this.notifier.settle(outcome.run.userId, RUNS_USED_UP)
    await this.sendStage(outcome.run, STAGE.Search)
    return succeeded(outcome.run)
  }

  /** The review a post starts waiting in at this moment, by the rules it was written under. */
  private newReview(rules: ReviewRules): NewReview {
    const ends = reviewWaitEnds(this.clock.now(), rules.waitHours)
    return { ...rules, ...(rules.noExpiry ? { remindAt: ends } : { expiresAt: ends }) }
  }

  private async finishStage(
    runId: string,
    stage: RunStage,
    to: RunState,
    state: typeof STAGE_STATE.Done | typeof STAGE_STATE.Failed,
    error?: string,
    attempts?: number,
    review?: NewReview
  ): Promise<StoredRun | null> {
    const run = await this.repository.find(runId)
    if (run === null) return null
    const at = this.clock.now()
    return this.repository.move(runId, {
      from: [STAGE_FLOW[stage].during],
      to,
      stage,
      record: { ...run.stages[stage], state, ...(error !== undefined && { error }), finishedAt: at.toISOString() },
      at,
      ...(attempts !== undefined && { attempts }),
      ...(review !== undefined && { review })
    })
  }
}
