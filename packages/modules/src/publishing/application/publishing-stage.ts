import { OneAtATime } from './one-at-a-time.js'
import {
  DESTINATION_MODE,
  DIGEST_CHANNEL,
  type Destination,
  NETWORK,
  PUBLISHING_ACTION,
  type PublishingAction,
  stageQueue
} from '@quaerentor/contracts'
import {
  type Clock,
  type JobQueue,
  type Logger,
  NOTIFICATION_KIND,
  type Notifier,
  OWN_FAULT,
  describeError,
  PassingFailure,
  type ReaderFeed,
  REVIEW_AT_END,
  REVIEW_STATE,
  RUN_STATE,
  RUN_TRIGGER,
  type RunState,
  secretCleaner,
  STAGE
} from '@quaerentor/kernel'
import type { BotSecrets, Bots } from '../../bots/index.js'
import {
  BrokenRuns,
  readersGetPost,
  type RunFailureCause,
  type Runs,
  STAGE_RETRY,
  stageFailureOf,
  type StoredRun
} from '../../runs/index.js'
import type { PostRewriter, WrittenPost, Writings } from '../../writing/index.js'
import {
  DELIVERY_STATE,
  deliveryStateOf,
  type DeliveryMessage,
  isUnsent,
  messagesOf,
  reachedNothing,
  sendsRestItself,
  stoppedUnanswered,
  wentOut
} from '../domain/delivery.js'
import { retentionCutoff, UNPUBLISHED_POST_DAYS } from '../domain/retention-cutoff.js'
import {
  ANSWER_KIND,
  ANSWER_OUTCOME,
  type ActionAnswer,
  channelsLine,
  leftLine,
  messagesOut,
  missingIn,
  sentMessages,
  tellAnswer
} from './action-answers.js'
import type { Delivery, DeliveryRepository, ReaderDeliveryRepository } from './delivery-repository.js'
import {
  DIGEST_DELETABLE_MS,
  DIGEST_STOPPED,
  DIGEST_WAITS_MS,
  DigestDelivery,
  type DigestOutlet,
  nameBlock
} from './digest-delivery.js'
import { anyLiveChannel } from './live-channels.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from './network-publisher.js'
import { ReaderDelivery } from './reader-delivery.js'
import type { SnapshotFollower } from '../../bot-versions/index.js'
import type { RunEraser } from './run-eraser.js'

/** A channel that refused the bot, its token or its rights, or put it out, is the user's own setup and no incident (task 18.3). */
export const publishingFailureOf = (error: unknown): RunFailureCause =>
  stageFailureOf(
    error,
    error instanceof MessageNotSent && (error.accessLost || error.botRefused || error.blocked)
      ? OWN_FAULT.ChannelRefused
      : undefined
  )

/** The token of `PublishingStage` among the providers. */
export const PUBLISHING_STAGE = Symbol('PublishingStage')

const MINUTE_MS = 60_000

/** The id of the job that sends the rest of a run's post for the `later` time, from 0. */
const restJobId = (runId: string, later: number): string => `${runId}-${PUBLISHING_ACTION.SendRest}-${String(later)}`

/**
 * The waits of a waiting digest of a bot with channels too: short, as the run stays publishing and would hold back the next one of the
 * channels.
 */
const MIXED_WAITS_MS: readonly number[] = [2, 3, 10, 30].map((minutes) => minutes * MINUTE_MS)

/**
 * The waits before the service sends the rest of a post that a channel got only part of: 2 minutes after the run sent it, then 3 more, so
 * about 2 and 5 minutes later.
 */
export const REST_LATER_WAITS_MS: readonly number[] = [2 * MINUTE_MS, 3 * MINUTE_MS]

/** What a publishing job says besides its run and action. */
export interface PublishingJob {
  /** The queue's id of the job. */
  readonly jobId?: string
  /** Which of the later sendings of the rest it is, from 0. */
  readonly later?: number
  /** Who asked for the clearing, the resend or the take-down: the outcome is told to them. */
  readonly askedBy?: string
}

/** How one delivery is sent: whether a passing failure may be tried again, and whether a user asked for it. */
interface Sending {
  readonly lastTry: boolean
  readonly byUser: boolean
  /** The first sending of the run's post, and not the rest of it after a break nor a resend: the only one that may take readers for a test post (I-238). */
  readonly first?: boolean
}

/** The run whose user is told when a delivery finds the bot's way into its channel lost. */
type RunToSend = Pick<StoredRun, 'userId' | 'botId' | 'id'>

/** The name of a destination that the bot cannot post in, which goes on until a post goes out there. */
const lostAccess = (botId: string, destinationId: string): string => `bot-token:${botId}:${destinationId}`

/** The most posts the end of whose wait, or whose reminder, one pass of the maintenance job settles; the rest wait for the next pass. */
const SETTLED_PER_PASS = 200

/**
 * The third stage of a run (0.1.0's publisher, per bot): each destination's post sent to its channel with the bot's own token, split by
 * Telegram's limits, its media first, every message id saved as soon as Telegram gives it, so that a job delivered again sends only the
 * messages that have none, and a message that got no answer in time is never sent again (record 0002, rule 3). A channel that got only a
 * part gets the rest later, in order, unless its last message stayed unanswered; the run stays publishing meanwhile, so that no resend works
 * beside it. It also sends again what a post did not deliver, takes a post down, and deletes the posts past their bot's retention period.
 */
export class PublishingStage {
  /** A run's jobs work one after another: its publishing, a resend, the rest of it and its take-down read and write the same posts. */
  private readonly runsAtWork = new OneAtATime()
  /** The posts of one chat go out one after another, so the messages of two of them do not mix. */
  private readonly chatsAtWork = new OneAtATime()
  private readonly digest: DigestDelivery
  /** The sending to the readers of a bot (task 27.2); none where the process has no readers, which then are never written to. */
  private readonly readers: ReaderDelivery | undefined

  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly secrets: BotSecrets,
    private readonly writings: Writings,
    private readonly deliveries: DeliveryRepository,
    private readonly network: NetworkPublisher,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly eraser: RunEraser,
    private readonly notifier: Notifier,
    private readonly rewriter: PostRewriter,
    private readonly outlet: DigestOutlet,
    private readonly follower: SnapshotFollower,
    private readonly readerRows?: ReaderDeliveryRepository,
    private readonly feed?: ReaderFeed
  ) {
    this.digest = new DigestDelivery(outlet, network, log, (delivery) => this.save(delivery))
    this.readers =
      readerRows === undefined || this.feed === undefined
        ? undefined
        : new ReaderDelivery(this.feed, outlet, network, log, readerRows, clock)
  }

  handle(runId: string, action: PublishingAction, lastTry: boolean, job: PublishingJob = {}): Promise<void> {
    return this.runsAtWork.run(runId, () => this.act(runId, action, lastTry, job))
  }

  private async act(runId: string, action: PublishingAction, lastTry: boolean, job: PublishingJob): Promise<void> {
    if (action === PUBLISHING_ACTION.TakeDown)
      return this.answering(runId, job.askedBy, lastTry, ANSWER_KIND.TakeDown, (run) =>
        this.takeDown(runId, run, lastTry)
      )
    if (action === PUBLISHING_ACTION.Clear)
      return this.answering(runId, job.askedBy, lastTry, ANSWER_KIND.Clear, (run) =>
        this.clear(runId, run, job.askedBy, lastTry)
      )
    if (action === PUBLISHING_ACTION.Resend)
      return this.answering(runId, job.askedBy, lastTry, ANSWER_KIND.Resend, (run) =>
        this.resend(runId, run, job.jobId ?? `${runId}-${action}`, lastTry)
      )
    const run = await this.runs.begin(runId, STAGE.Publishing)
    if (run === null) return
    const rest = action === PUBLISHING_ACTION.SendRest
    try {
      // The text its user left of a reviewed post goes in place of the written one, once; a try again sets the same text
      await this.applyReview(run)
      const { deliveries, readers, waits } = await this.deliver(run, { lastTry, byUser: false, first: !rest })
      const delivered = [...deliveries, ...readers].some((delivery) => wentOut(delivery.state))
      if (await this.queueRest(run, deliveries, waits, rest ? (job.later ?? 0) + 1 : 0)) return
      // Told before the run ends, so that a try again after a stop still tells it: the same channel of a run is told once
      await this.tellPartly(run)
      await this.runs.complete(runId, STAGE.Publishing, delivered ? RUN_STATE.Published : RUN_STATE.NotDelivered)
    } catch (error) {
      if (error instanceof PassingFailure) throw error
      if (!rest) {
        return this.runs.fail(runId, STAGE.Publishing, describeError(error), undefined, publishingFailureOf(error))
      }
      // The post is out: the run stays published, and its user may still send the rest
      this.log.error({ runId, error: describeError(error) }, 'the rest of a post was not sent')
      await this.tellPartly(run)
      await this.runs.complete(runId, STAGE.Publishing, RUN_STATE.Published)
    }
  }

  /**
   * Does a job that a person asked for, and tells them its outcome (I-115). A try that will be made again tells nothing; the last one that
   * fails tells that it failed, and a job that its admin retries from the queues' page tells its own outcome once it ends.
   */
  private async answering(
    runId: string,
    askedBy: string | undefined,
    lastTry: boolean,
    kind: ActionAnswer['kind'],
    work: (run: StoredRun | null) => Promise<ActionAnswer>
  ): Promise<void> {
    // Before the work: a clearing deletes the run
    const run = await this.runs.find(runId)
    let answer: ActionAnswer
    try {
      answer = await work(run)
    } catch (error) {
      if (!(error instanceof PassingFailure) && lastTry) {
        const failed = { kind, outcome: ANSWER_OUTCOME.Failed, params: { reason: describeError(error) } }
        await tellAnswer(this.notifier, this.bots, askedBy, run, runId, failed)
      }
      throw error
    }
    await tellAnswer(this.notifier, this.bots, askedBy, run, runId, answer)
  }

  /**
   * Ends the waiting of the posts whose time is up, and reminds of the posts that wait with no expiry (a job of the maintenance queue, task 24.4):
   * a post is published by itself to the channels live now or dropped, by the rules it was written under, with its items freed or kept; a post
   * whose rules say publish but that has no live channel left is dropped, its items kept. A person's decision that came first stands, the
   * conditional update of the review decides once. How many posts were ended.
   */
  async settleReviews(): Promise<number> {
    const at = this.clock.now()
    let ended = 0
    for (const run of await this.runs.dueReviews(SETTLED_PER_PASS)) {
      try {
        const publish =
          run.review?.atEnd === REVIEW_AT_END.Publish &&
          (await anyLiveChannel(this.bots, this.writings, run, this.feed))
        const decided = await this.runs.decideReview(run.id, { outcome: publish ? 'publish-at-end' : 'expire', at })
        if (decided === null) continue
        ended += 1
        if (publish) await this.runs.sendStage(decided, STAGE.Publishing)
      } catch (error) {
        // One post that cannot be settled holds back no other; the next pass tries it again
        this.log.error({ runId: run.id, error: describeError(error) }, "the end of a post's wait was not settled")
      }
    }
    if (ended > 0) this.log.info({ ended }, 'posts that waited for review ended their wait')
    await this.runs.remindReviews(SETTLED_PER_PASS)
    return ended
  }

  /** Sets the written posts of a run that waited for review to the text its user left of them. */
  private async applyReview({ id, review }: StoredRun): Promise<void> {
    if (review?.state === REVIEW_STATE.Published && review.edits !== undefined && review.edits.length > 0)
      await this.writings.editPosts(id, review.edits)
  }

  /** Ends or takes on the runs that broke off (I-107), a job of the maintenance queue. */
  recoverBrokenRuns(): Promise<void> {
    return new BrokenRuns(this.runs, this.queue, this.clock, this.log, {
      tellPartly: (run) => this.tellPartly(run),
      posted: async (runId) => (await this.everyDeliveryOf(runId)).some((delivery) => wentOut(delivery.state)),
      laterJobsOf: (runId) => DIGEST_WAITS_MS.map((_wait, later) => restJobId(runId, later))
    }).recover()
  }

  /**
   * Deletes the published posts older than the retention period in force (0.1.0's retention, a job of the maintenance queue); how many it
   * deleted. The period is the bot's of today, whenever the post was sent. A post that cannot be deleted does not stop the others: it stays,
   * and the next pass tries it again. The posts of the previews and of the test runs reached no channel: they are emptied after a period
   * of their own (I-128), whatever the bot's retention.
   */
  async deleteExpired(): Promise<number> {
    const now = this.clock.now()
    let deleted = 0
    for (const { botId, days } of await this.bots.retentions()) {
      for (const delivery of await this.deliveries.outBefore(botId, retentionCutoff(now, days))) {
        // Telegram lets a message of a private chat be deleted for 48 hours only: the digest is kept
        if (delivery.chat === DIGEST_CHANNEL) continue
        if (await this.expire(delivery)) deleted += 1
      }
    }
    await this.cleanCandidates()
    return deleted + (await this.emptyUnpublished(now))
  }

  /** The clean-up of the old candidate records, on when the owner sets it (I-116); a failure leaves them for the next pass. */
  private async cleanCandidates(): Promise<void> {
    try {
      const cleaned = await this.runs.deleteOldCandidates()
      if (cleaned > 0) this.log.info({ cleaned }, 'the old candidate records were cleaned up')
    } catch (error) {
      this.log.error({ error: describeError(error) }, 'the old candidate records were not cleaned up')
    }
  }

  /** A failure leaves the posts of the previews as they are: the next pass tries again, and the deliveries' count stands. */
  private async emptyUnpublished(now: Date): Promise<number> {
    try {
      return await this.eraser.emptyUnpublishedBefore(retentionCutoff(now, UNPUBLISHED_POST_DAYS), now)
    } catch (error) {
      this.log.error({ error: describeError(error) }, 'the posts of the previews past their period were not emptied')
      return 0
    }
  }

  private async expire(delivery: Delivery): Promise<boolean> {
    const of = { runId: delivery.runId, destinationId: delivery.destinationId }
    try {
      const ids = delivery.messages.flatMap(({ id }) => (id === undefined ? [] : [id]))
      const failure = await this.deleteWith(delivery, ids)
      if (failure !== undefined) {
        this.log.warn({ ...of, reason: failure.reason }, 'a post past its retention was not deleted')
        return false
      }
      await this.save({ ...delivery, state: DELIVERY_STATE.Deleted, deletedAt: this.clock.now() })
      return true
    } catch (error) {
      this.log.error({ ...of, error: describeError(error) }, 'a post past its retention was not deleted')
      return false
    }
  }

  /**
   * A user's resend: every unsent message of the run's post, but never one that got no answer in time. A post that reached no destination
   * is written again first, once for the job, and then sent by the bot's settings of now. The answer says what was sent and what is still missing.
   */
  private async resend(runId: string, found: StoredRun | null, jobId: string, lastTry: boolean): Promise<ActionAnswer> {
    const answer = (outcome: ActionAnswer['outcome'], params?: ActionAnswer['params']): ActionAnswer => ({
      kind: ANSWER_KIND.Resend,
      outcome,
      ...(params && { params })
    })
    const before = messagesOut(await this.everyDeliveryOf(runId))
    const run = await this.runs.beginResend(runId, jobId)
    if (run === null) {
      this.log.warn({ runId, state: found?.state }, 'a resend was refused: the run is not in a state that sends again')
      return answer(ANSWER_OUTCOME.NotResendable, found === null ? {} : { state: found.state })
    }
    let rejected = false
    let notWritten: string | undefined
    try {
      const post = await this.postToSend(run, lastTry)
      if ('failed' in post) notWritten = post.failed
      // The language check may leave nothing of a post written again, for any destination
      else if (post.rewritten && (await this.writings.postsOf(runId)).length === 0) rejected = true
      // A digest that waits stays with its reason: the user sends again, as no later job may begin a resend's run
      else await this.deliver(run, { lastTry, byUser: true }, post.version)
    } catch (error) {
      if (!(error instanceof PassingFailure)) await this.endResend(runId)
      throw error
    }
    await this.endResend(runId, rejected ? RUN_STATE.Rejected : RUN_STATE.NotDelivered)
    if (rejected) return answer(ANSWER_OUTCOME.Rejected)
    if (notWritten !== undefined) return answer(ANSWER_OUTCOME.NotWritten, { reason: notWritten })
    const after = await this.everyDeliveryOf(runId)
    const sent = messagesOut(after) - before
    const { channels, missing, reason } = missingIn(after)
    if (missing > 0) return answer(ANSWER_OUTCOME.SentPartly, { sent, missing, channels, ...(reason && { reason }) })
    return sent > 0 ? answer(ANSWER_OUTCOME.Sent, { sent }) : answer(ANSWER_OUTCOME.Whole)
  }

  /**
   * The post a resend sends: one that reached no destination is written again first, once for the job; one that a channel may have is sent
   * on as it is. `rewritten` when this job wrote it, and the version of the bot it is sent by. `failed` with the reason when it could not be
   * written: its deliveries say why too, and it stays composed.
   */
  private async postToSend(
    run: StoredRun,
    lastTry: boolean
  ): Promise<{ readonly version: number; readonly rewritten: boolean } | { readonly failed: string }> {
    const record = run.stages[STAGE.Publishing]
    const version = record.postVersion ?? run.botVersion
    if (record.rewritten === true) return { version, rewritten: true }
    // The text that its user approved is sent again as it is, and never written again (task 24.1)
    if (run.review?.state === REVIEW_STATE.Published) return { version, rewritten: false }
    const deliveries = await this.everyDeliveryOf(run.id)
    const untouched = deliveries.every(
      ({ state, messages }) => state !== DELIVERY_STATE.Deleted && reachedNothing(messages)
    )
    if (!untouched) return { version, rewritten: false }
    const outcome = await this.rewriter.rewrite(run, record.refilled !== true)
    if ('failed' in outcome) {
      this.log.warn({ runId: run.id, reason: outcome.failed }, 'a post was not written again')
      if (outcome.passing && !lastTry) {
        await this.runs.mark(run, STAGE.Publishing, { refilled: true })
        throw new PassingFailure(outcome.failed)
      }
      for (const delivery of deliveries)
        await this.save({ ...delivery, error: `the post was not written again: ${outcome.failed}` })
      return { failed: outcome.failed }
    }
    await this.deliveries.discard(run.id)
    await this.readerRows?.discard(run.id)
    // Told before the mark, so that a try again after a stop still tells it: the same destination of a run is told once
    for (const destinationId of outcome.rejected) await this.runs.rejected(run.id, destinationId)
    await this.runs.mark(run, STAGE.Publishing, { rewritten: true, postVersion: outcome.version })
    return { version: outcome.version, rewritten: true }
  }

  private async endResend(runId: string, undelivered: RunState = RUN_STATE.NotDelivered): Promise<void> {
    const delivered = (await this.everyDeliveryOf(runId)).some((delivery) => wentOut(delivery.state))
    await this.runs.complete(runId, STAGE.Publishing, delivered ? RUN_STATE.Published : undelivered)
  }

  /**
   * Sends the rest of the post later, when a channel misses a part that the service sends itself, or a digest waits for the service's bot;
   * whether it queued that.
   */
  private async queueRest(
    run: StoredRun,
    deliveries: readonly Delivery[],
    digestWaits: readonly number[] | undefined,
    later: number
  ): Promise<boolean> {
    const channelMisses =
      deliveries.some((delivery) => wentOut(delivery.state)) &&
      deliveries.some(({ chat, state, messages }) => chat !== DIGEST_CHANNEL && sendsRestItself(state, messages))
    const delayMs = digestWaits?.[later] ?? (channelMisses ? REST_LATER_WAITS_MS[later] : undefined)
    if (delayMs === undefined) return false
    await this.queue.send(
      stageQueue(STAGE.Publishing, run.runnerGroup),
      { runId: run.id, action: PUBLISHING_ACTION.SendRest, later },
      {
        id: restJobId(run.id, later),
        delayMs,
        retry: STAGE_RETRY[STAGE.Publishing]
      }
    )
    return true
  }

  /**
   * Sends what each destination's post has not sent; the deliveries as they are then, the readers' too, and the waits of a digest that waits. The
   * post of the digest goes to the owner's own chat where that is on, and to the bot's readers where the rule lets it (task 27.2), once for each.
   */
  private async deliver(
    run: StoredRun,
    sending: Sending,
    version = run.stages[STAGE.Publishing].postVersion ?? run.botVersion
  ): Promise<{ deliveries: Delivery[]; readers: readonly Delivery[]; waits?: readonly number[] }> {
    const configuration = await this.bots.configurationOf(run.botId, version)
    if (configuration === null) return { deliveries: [], readers: [] }
    const deliveries: Delivery[] = []
    let readers: readonly Delivery[] = []
    let waits: readonly number[] | undefined
    const channels = configuration.destinations.some(({ network }) => network !== NETWORK.Digest)
    const sendsTo = await this.sentTo(run)
    // Which posts go to the readers is one rule (`readersGetPost`): a preview, a test run and a test of a channel never do
    const toReaders = this.readers
    // The readers of a test post are the ones of the press: they are taken at its first sending alone, so that a rest or a resend, hours or days later, never sends
    // it to a person who came since, nor to those of a test that an older version made for the owner alone (I-238)
    const test = run.trigger === RUN_TRIGGER.ChannelTest
    const mayTake = !test || sending.first === true || (await this.readerRows?.stateOf(run.id))?.taken === true
    for (const post of await this.writings.postsOf(run.id)) {
      const destination = configuration.destinations.find((candidate) => candidate.id === post.destinationId)
      if (destination === undefined) continue
      const ownerOn = sendsTo.owner(destination.id)
      if (destination.network !== NETWORK.Digest) {
        // A run goes by the settings it started with, but nothing goes to a channel that is off now: not its post, nor the rest, nor a resend
        if (!ownerOn) continue
        const delivery = await this.open(run, destination, post)
        deliveries.push(await this.chatsAtWork.run(delivery.chat, () => this.send(delivery, run, sending)))
        continue
      }
      const ownerChat = ownerOn ? await this.outlet.chatOf(run.userId) : null
      const covered = ownerOn && (await this.wentToReader(run.id, ownerChat))
      if (ownerOn && !covered) {
        const delivery = await this.open(run, destination, post)
        // The posts of several bots of a user go out one after another; a chat of another user does not wait
        const sent = await this.chatsAtWork.run(`${DIGEST_CHANNEL}:${run.userId}`, () =>
          this.digest.send(run, configuration, delivery, sending.byUser)
        )
        deliveries.push(sent.delivery)
        if (sent.waiting) waits = channels ? MIXED_WAITS_MS : DIGEST_WAITS_MS
      }
      // A post that was emptied after its days has nothing to send to a reader who was not taken yet
      const readable = post.deletedAt === undefined || (await this.readerRows?.stateOf(run.id))?.taken === true
      if (toReaders !== undefined && readable && mayTake && sendsTo.readers(destination.id)) {
        const messages = await this.messagesOf(run, destination, post)
        // The chat that the digest wrote to is not written to again as a reader's, though the digest is off now; one the reader got it in is the reader's
        const written = covered ? null : (ownerChat ?? (await this.digestWentTo(run.id, destination.id)))
        const sent = await this.chatsAtWork.run(`${DIGEST_CHANNEL}:readers:${run.userId}`, () =>
          toReaders.send(run, configuration, { destinationId: destination.id, messages }, written, sending.byUser)
        )
        readers = sent.deliveries
        if (sent.waiting) waits = channels ? MIXED_WAITS_MS : DIGEST_WAITS_MS
      }
    }
    return { deliveries, readers, ...(waits && { waits }) }
  }

  /** Whether the post already went to a chat as a reader's: the owner's own chat, once the owner switched it on, is not written to a second time. */
  private async wentToReader(runId: string, chat: string | null): Promise<boolean> {
    if (chat === null || this.readerRows === undefined) return false
    return (await this.readerRows.ofRun(runId)).some(
      ({ reader, messages }) => reader === chat && messages.some((message) => !isUnsent(message))
    )
  }

  /** The private chat that the owner's digest of a run wrote a message to, whether the digest is on now or not; none if it wrote to none. */
  private async digestWentTo(runId: string, destinationId: string): Promise<string | null> {
    const sent = (await this.deliveries.ofRun(runId)).find(
      (delivery) => delivery.destinationId === destinationId && delivery.messages.some((message) => !isUnsent(message))
    )
    return sent?.privateChat ?? null
  }

  /** The owner's deliveries of a run and the readers'. */
  private async everyDeliveryOf(runId: string): Promise<Delivery[]> {
    return [...(await this.deliveries.ofRun(runId)), ...((await this.readerRows?.ofRun(runId)) ?? [])]
  }

  /**
   * Whom the bot's settings of now let a run's post go to, by destination: the owner's own chat, not where it is off (task 21.14), and for a post
   * that waited for review (task 24.1), which a user publishes later than it was written, only where it is live now, so not where it was switched
   * to test or off, or taken from the bot, meanwhile; and the readers, by the rule of `readersGetPost`: the digest's post, whether the owner's own
   * chat is on or off, and not where the digest is a test, nor taken from the bot, unless the run is the test post pressed for that digest in test mode (I-238).
   */
  private async sentTo(
    run: Pick<StoredRun, 'userId' | 'botId' | 'review' | 'trigger' | 'destinationId'>
  ): Promise<{ owner: (destinationId: string) => boolean; readers: (destinationId: string) => boolean }> {
    const newest = await this.bots.newestOf(run.userId, run.botId)
    const destinations = newest?.configuration.destinations ?? []
    const readers = new Set(destinations.filter((destination) => readersGetPost(destination, run)).map(({ id }) => id))
    if (run.review?.state === REVIEW_STATE.Published) {
      const live = new Set(destinations.filter(({ mode }) => mode === DESTINATION_MODE.Live).map(({ id }) => id))
      return { owner: (id) => live.has(id), readers: (id) => readers.has(id) }
    }
    const off = new Set(destinations.filter(({ mode }) => mode === DESTINATION_MODE.Off).map(({ id }) => id))
    return { owner: (id) => !off.has(id), readers: (id) => readers.has(id) }
  }

  /** The messages of a destination's post; a digest's post names its bot, as several write to one chat. */
  private async messagesOf(run: StoredRun, destination: Destination, post: WrittenPost): Promise<DeliveryMessage[]> {
    const name = destination.network === NETWORK.Digest ? await this.bots.nameOf(run.userId, run.botId) : undefined
    const blocks = name === undefined ? post.blocks : [nameBlock(name), ...post.blocks]
    return messagesOf(blocks, post.media)
  }

  /** The delivery of a post to a destination; a digest's post names its bot, as several write to one chat. */
  private async open(run: StoredRun, destination: Destination, post: WrittenPost): Promise<Delivery> {
    return this.deliveries.open(
      {
        runId: run.id,
        destinationId: destination.id,
        botId: run.botId,
        chat: destination.channel,
        messages: await this.messagesOf(run, destination, post)
      },
      this.clock.now()
    )
  }

  /**
   * Sends the unsent messages of one delivery in order, saving each id at once, and stops at the first that fails; a passing failure leaves
   * the rest to the queue's next try. A delivery that was taken down is left alone, and so is one whose last message stayed unanswered,
   * unless its user asks: the resend then sends what comes after that message.
   */
  private async send(delivery: Delivery, run: RunToSend, { lastTry, byUser }: Sending): Promise<Delivery> {
    if (delivery.state === DELIVERY_STATE.Deleted || !delivery.messages.some(isUnsent)) return delivery
    if (!byUser && stoppedUnanswered(delivery.messages)) return delivery
    const messages: DeliveryMessage[] = [...delivery.messages]
    // The reason is this try's: a try that sends everything clears an earlier one
    const saveAs = (reason?: string): Promise<Delivery> =>
      this.save({ ...delivery, messages, state: deliveryStateOf(messages), error: reason })
    const token = await this.secrets.tokenOf(delivery.botId, delivery.destinationId)
    if (token === null) return saveAs('the destination has no token')
    const clean = secretCleaner([token])
    for (const [index, message] of messages.entries()) {
      if (!isUnsent(message)) continue
      try {
        messages[index] = { ...message, id: await this.network.send(token, delivery.chat, message) }
        await saveAs()
      } catch (error) {
        if (!(error instanceof MessageNotSent)) throw error
        const reason = clean(error.message)
        if (error.accessLost) await this.tellAccessLost(run, delivery.destinationId)
        if (error.failure === SEND_FAILURE.Unanswered) messages[index] = { ...message, unknown: true }
        const stopped = await saveAs(reason)
        if (error.failure === SEND_FAILURE.Passing && !lastTry) {
          this.log.warn(
            { runId: delivery.runId, destinationId: delivery.destinationId, reason },
            'a send is tried again'
          )
          throw new PassingFailure(reason, error.retryAfterMs)
        }
        this.log.warn(
          { runId: delivery.runId, destinationId: delivery.destinationId, reason },
          'a post was not delivered'
        )
        return stopped
      }
    }
    await this.notifier.settle(run.userId, lostAccess(delivery.botId, delivery.destinationId))
    return saveAs()
  }

  /** Tells the run's user, for each channel that got only a part of the post, how much of it and why (I-109). */
  private async tellPartly({ userId, botId, id }: RunToSend): Promise<void> {
    const partly = (await this.deliveries.ofRun(id)).filter((delivery) => delivery.state === DELIVERY_STATE.Partly)
    if (partly.length === 0) return
    // A name that cannot be read leaves the notification without it
    const botName = await this.bots.nameOf(userId, botId).catch(() => undefined)
    for (const { destinationId, chat, messages, error } of partly) {
      await this.notifier.tell(userId, {
        kind: NOTIFICATION_KIND.PostPartlyDelivered,
        params: {
          botId,
          runId: id,
          channel: chat,
          sent: messages.filter((message) => message.id !== undefined).length,
          total: messages.length,
          ...(botName !== undefined && { botName }),
          ...(error !== undefined && { reason: error })
        },
        key: `${NOTIFICATION_KIND.PostPartlyDelivered}:${id}:${destinationId}`
      })
    }
  }

  private async tellAccessLost({ userId, botId, id }: RunToSend, destinationId: string): Promise<void> {
    // A name that cannot be read leaves the notification without it
    const botName = await this.bots.nameOf(userId, botId).catch(() => undefined)
    await this.notifier.tellOngoing(userId, lostAccess(botId, destinationId), {
      kind: NOTIFICATION_KIND.BotTokenLost,
      params: { botId, runId: id, ...(botName !== undefined && { botName }) }
    })
  }

  /** A reader's delivery is the readers' store's, any other the deliveries'. */
  private async store(delivery: Delivery, now: Date): Promise<void> {
    if (delivery.reader === undefined) await this.deliveries.save(delivery, now)
    else await this.readerRows?.save(delivery, now)
  }

  private async save(delivery: Delivery): Promise<Delivery> {
    const now = this.clock.now()
    const out = delivery.state === DELIVERY_STATE.Delivered || delivery.state === DELIVERY_STATE.Partly
    const saved = { ...delivery, ...(out && delivery.deliveredAt === undefined && { deliveredAt: now }) }
    await this.store(saved, now)
    return saved
  }

  /**
   * An admin's clearing of a run: every message of its post comes down from every destination (one already gone counts as deleted), and only
   * when none is left the store deletes the run and all it left, in one transaction. A message that cannot be deleted leaves the store as it
   * is, with the reason on its delivery, and the clearing can be asked again. The answer says which of these it came to.
   */
  private async clear(
    runId: string,
    run: StoredRun | null,
    askedBy: string | undefined,
    lastTry: boolean
  ): Promise<ActionAnswer> {
    const answer = (outcome: ActionAnswer['outcome'], params?: ActionAnswer['params']): ActionAnswer => ({
      kind: ANSWER_KIND.Clear,
      outcome,
      ...(params && { params })
    })
    if (run === null) return answer(ANSWER_OUTCOME.Gone)
    // Before any message comes down: a run of the bot that works would make the store refuse after the channel's post is gone
    if (await this.eraser.busy(runId)) {
      this.log.warn({ runId, clearedBy: askedBy }, 'a run was not cleared: a run of its bot works')
      return answer(ANSWER_OUTCOME.Running)
    }
    const rules = (await this.bots.configurationOf(run.botId, run.botVersion))?.sources.outlets
    const minKeptRuns = rules?.minKeptRuns ?? Number.POSITIVE_INFINITY
    let messages = 0
    let unknown = 0
    let refused: string | undefined
    for (const delivery of await this.everyDeliveryOf(runId)) {
      unknown += delivery.messages.filter((message) => message.id === undefined && message.unknown === true).length
      const ids = delivery.messages.flatMap(({ id }) => (id === undefined ? [] : [id]))
      if (delivery.state === DELIVERY_STATE.Deleted || ids.length === 0) continue
      // A digest past its 48 hours stays in its user's chat, and the run is cleared all the same
      if (delivery.chat === DIGEST_CHANNEL && tooOldToDelete(delivery, this.clock.now())) continue
      const failure = await this.deleteAll(delivery, ids, lastTry)
      if (failure === undefined) messages += ids.length
      else refused = failure
    }
    if (refused !== undefined) {
      this.log.warn(
        { runId, clearedBy: askedBy, reason: refused },
        'a run was not cleared: a message of its post could not be deleted'
      )
      return answer(ANSWER_OUTCOME.MessageKept, { messages, reason: refused })
    }
    if (unknown > 0) {
      this.log.warn(
        { runId, clearedBy: askedBy, unknown },
        'a message that got no answer when sent is not deleted from its channel'
      )
    }
    const outcome = await this.eraser.erase(runId, minKeptRuns)
    if (!('erased' in outcome)) {
      this.log.warn({ runId, clearedBy: askedBy, refused: outcome.refused }, 'a run was not cleared')
      return answer(outcome.refused === 'running' ? ANSWER_OUTCOME.Running : ANSWER_OUTCOME.Gone)
    }
    this.log.info(
      { runId, botId: run.botId, clearedBy: askedBy, messages, ...outcome.erased, left: outcome.left },
      'a run was cleared'
    )
    // The sites that the run had found are gone from the bot, an automatic version of it: a public snapshot that follows the bot follows this too (I-203)
    await this.follower.follow(run.botId).catch((error: unknown) => {
      this.log.warn(
        { runId, botId: run.botId, error: String(error) },
        'the public snapshot of a bot did not follow its sources'
      )
    })
    const counts = { messages, unknown, items: outcome.erased.items, candidates: outcome.erased.candidates }
    return outcome.left.length === 0
      ? answer(ANSWER_OUTCOME.Cleared, counts)
      : answer(ANSWER_OUTCOME.ClearedWithLeft, { ...counts, left: leftLine(outcome.left) })
  }

  /** The token and the chat of a delivery's messages, or why they cannot be deleted. */
  private async placeOf(delivery: Delivery): Promise<{ token: string; chat: string } | { reason: string }> {
    if (delivery.chat !== DIGEST_CHANNEL) {
      const token = await this.secrets.tokenOf(delivery.botId, delivery.destinationId)
      return token === null ? { reason: 'the destination has no token' } : { token, chat: delivery.chat }
    }
    if (tooOldToDelete(delivery, this.clock.now())) return { reason: DIGEST_STOPPED.TooOld }
    const { token } = this.outlet
    if (token === '' || delivery.privateChat === undefined) return { reason: DIGEST_STOPPED.NoServiceBot }
    return { token, chat: delivery.privateChat }
  }

  /**
   * Deletes the messages of a delivery and marks it deleted, which is true of it from here on whatever the store does next; the reason of the
   * first message that cannot be deleted, also kept on the delivery. A passing failure of the network is tried again by the queue.
   */
  private async deleteAll(delivery: Delivery, ids: readonly number[], lastTry: boolean): Promise<string | undefined> {
    const failure = await this.deleteWith(delivery, ids)
    if (failure === undefined) {
      await this.save({ ...delivery, state: DELIVERY_STATE.Deleted, deletedAt: this.clock.now() })
      return undefined
    }
    await this.save({ ...delivery, error: `the post could not be cleared: ${failure.reason}` })
    if (failure.passing && !lastTry) throw new PassingFailure(failure.reason, failure.retryAfterMs)
    return failure.reason
  }

  private async deleteWith(
    delivery: Delivery,
    ids: readonly number[]
  ): Promise<{ reason: string; passing: boolean; retryAfterMs?: number } | undefined> {
    const place = await this.placeOf(delivery)
    if ('reason' in place) return { reason: place.reason, passing: false }
    const clean = secretCleaner([place.token])
    for (const id of ids) {
      try {
        await this.network.delete(place.token, place.chat, id)
      } catch (error) {
        if (!(error instanceof MessageNotSent)) throw error
        return {
          reason: clean(error.message),
          passing: error.failure === SEND_FAILURE.Passing,
          ...(error.retryAfterMs !== undefined && { retryAfterMs: error.retryAfterMs })
        }
      }
    }
    return undefined
  }

  /**
   * A take-down: the messages of every delivery that is not down come down, a digest's too (Telegram deletes a private chat's messages for 48
   * hours only, which the reason says). One that cannot be deleted keeps its reason on its delivery, and the others go on; a failure that
   * passes is tried again by the queue. The answer says what came down and what did not.
   */
  private async takeDown(runId: string, run: StoredRun | null, lastTry: boolean): Promise<ActionAnswer> {
    // A post taken down is no post for readers who were not taken yet: a resend after it must not send it to them
    if (run !== null) await this.readerRows?.fix({ runId, botId: run.botId }, this.clock.now())
    let messages = 0
    const kept: Delivery[] = []
    for (const delivery of await this.everyDeliveryOf(runId)) {
      if (delivery.state === DELIVERY_STATE.Deleted) continue
      const ids = delivery.messages.flatMap(({ id }) => (id === undefined ? [] : [id]))
      const failure = ids.length === 0 ? undefined : await this.deleteWith(delivery, ids)
      if (failure === undefined) {
        await this.markDeleted(delivery)
        messages += ids.length
        continue
      }
      const failed = await this.save({ ...delivery, error: failure.reason })
      if (failure.passing && !lastTry) throw new PassingFailure(failure.reason, failure.retryAfterMs)
      this.log.warn(
        { runId, destinationId: delivery.destinationId, reason: failure.reason },
        'a post was not taken down'
      )
      kept.push(failed)
    }
    if (kept.length === 0)
      return {
        kind: ANSWER_KIND.TakeDown,
        outcome: messages > 0 ? ANSWER_OUTCOME.TakenDown : ANSWER_OUTCOME.NothingToTakeDown,
        params: { messages }
      }
    const stayed = channelsLine(kept.map((delivery) => ({ delivery, count: sentMessages(delivery.messages) })))
    const reason = kept.find(({ error }) => error !== undefined)?.error
    return {
      kind: ANSWER_KIND.TakeDown,
      outcome: ANSWER_OUTCOME.TakenDownPartly,
      params: { messages, channels: stayed, ...(reason !== undefined && { reason }) }
    }
  }

  private async markDeleted(delivery: Delivery): Promise<void> {
    await this.store({ ...delivery, state: DELIVERY_STATE.Deleted, deletedAt: this.clock.now() }, this.clock.now())
  }
}

/** Whether a digest's messages are past the 48 hours that Telegram lets them be deleted for. */
const tooOldToDelete = ({ deliveredAt }: Delivery, now: Date): boolean =>
  deliveredAt !== undefined && now.getTime() - deliveredAt.getTime() >= DIGEST_DELETABLE_MS
