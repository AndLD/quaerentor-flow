import { OneAtATime } from './one-at-a-time.js'
import { PUBLISHING_ACTION, type PublishingAction, stageQueue } from '@quaerentor/contracts'
import {
  type Clock,
  type JobQueue,
  type Logger,
  PassingFailure,
  RUN_STATE,
  secretCleaner,
  STAGE
} from '@quaerentor/kernel'
import type { BotSecrets, Bots } from '../../bots/index.js'
import { type Runs, STAGE_RETRY, type StoredRun } from '../../runs/index.js'
import type { Writings } from '../../writing/index.js'
import {
  DELIVERY_STATE,
  deliveryStateOf,
  type DeliveryMessage,
  isUnsent,
  messagesOf,
  sendsRestItself,
  stoppedUnanswered,
  wentOut
} from '../domain/delivery.js'
import { retentionCutoff } from '../domain/retention-cutoff.js'
import type { Delivery, DeliveryRepository } from './delivery-repository.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from './network-publisher.js'

/** The token of `PublishingStage` among the providers. */
export const PUBLISHING_STAGE = Symbol('PublishingStage')

/** The shortest retention period: the pass of the retention reads the deliveries at least this old. */
const SHORTEST_RETENTION_DAYS = 1

const MINUTE_MS = 60_000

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
}

/** How one delivery is sent: whether a passing failure may be tried again, and whether a user asked for it. */
interface Sending {
  readonly lastTry: boolean
  readonly byUser: boolean
}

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

  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly secrets: BotSecrets,
    private readonly writings: Writings,
    private readonly deliveries: DeliveryRepository,
    private readonly network: NetworkPublisher,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  handle(runId: string, action: PublishingAction, lastTry: boolean, job: PublishingJob = {}): Promise<void> {
    return this.runsAtWork.run(runId, () => this.act(runId, action, lastTry, job))
  }

  private async act(runId: string, action: PublishingAction, lastTry: boolean, job: PublishingJob): Promise<void> {
    if (action === PUBLISHING_ACTION.TakeDown) return this.takeDown(runId)
    if (action === PUBLISHING_ACTION.Resend) return this.resend(runId, job.jobId ?? `${runId}-${action}`, lastTry)
    const run = await this.runs.begin(runId, STAGE.Publishing)
    if (run === null) return
    const rest = action === PUBLISHING_ACTION.SendRest
    try {
      const deliveries = await this.deliver(run, { lastTry, byUser: false })
      const delivered = deliveries.some((delivery) => wentOut(delivery.state))
      if (delivered && (await this.queueRest(run, deliveries, rest ? (job.later ?? 0) + 1 : 0))) return
      await this.runs.complete(runId, STAGE.Publishing, delivered ? RUN_STATE.Published : RUN_STATE.NotDelivered)
    } catch (error) {
      if (error instanceof PassingFailure) throw error
      if (!rest) return this.runs.fail(runId, STAGE.Publishing, String(error))
      // The post is out: the run stays published, and its user may still send the rest
      this.log.error({ runId, error: String(error) }, 'the rest of a post was not sent')
      await this.runs.complete(runId, STAGE.Publishing, RUN_STATE.Published)
    }
  }

  /** Deletes the posts whose bot's retention period has passed (0.1.0's retention, a job of the maintenance queue). */
  async deleteExpired(): Promise<number> {
    const now = this.clock.now()
    const due = (await this.deliveries.keptSince(retentionCutoff(now, SHORTEST_RETENTION_DAYS))).filter(
      (delivery) =>
        delivery.deliveredAt !== undefined && delivery.deliveredAt < retentionCutoff(now, delivery.retentionDays ?? 0)
    )
    for (const delivery of due) await this.delete(delivery)
    return due.length
  }

  /** A user's resend: every unsent message of the run's post, but never one that got no answer in time. */
  private async resend(runId: string, jobId: string, lastTry: boolean): Promise<void> {
    const run = await this.runs.beginResend(runId, jobId)
    if (run === null) return
    try {
      await this.deliver(run, { lastTry, byUser: true })
    } catch (error) {
      if (!(error instanceof PassingFailure)) await this.endResend(runId)
      throw error
    }
    await this.endResend(runId)
  }

  private async endResend(runId: string): Promise<void> {
    const delivered = (await this.deliveries.ofRun(runId)).some((delivery) => wentOut(delivery.state))
    await this.runs.complete(runId, STAGE.Publishing, delivered ? RUN_STATE.Published : RUN_STATE.NotDelivered)
  }

  /** Sends the rest of the post later, when a channel misses a part that the service sends itself; whether it queued that. */
  private async queueRest(run: StoredRun, deliveries: readonly Delivery[], later: number): Promise<boolean> {
    const delayMs = REST_LATER_WAITS_MS[later]
    if (delayMs === undefined || !deliveries.some(({ state, messages }) => sendsRestItself(state, messages)))
      return false
    await this.queue.send(
      stageQueue(STAGE.Publishing, run.runnerGroup),
      { runId: run.id, action: PUBLISHING_ACTION.SendRest, later },
      {
        id: `${run.id}-${PUBLISHING_ACTION.SendRest}-${String(later)}`,
        delayMs,
        retry: STAGE_RETRY[STAGE.Publishing]
      }
    )
    return true
  }

  /** Sends what each destination's post has not sent; the deliveries as they are then. */
  private async deliver(run: StoredRun, sending: Sending): Promise<Delivery[]> {
    const configuration = await this.bots.configurationOf(run.botId, run.botVersion)
    const deliveries: Delivery[] = []
    for (const post of await this.writings.postsOf(run.id)) {
      const destination = configuration?.destinations.find((candidate) => candidate.id === post.destinationId)
      if (destination === undefined) continue
      const delivery = await this.deliveries.open(
        {
          runId: run.id,
          destinationId: destination.id,
          botId: run.botId,
          chat: destination.channel,
          messages: messagesOf(post.blocks, post.media),
          ...(configuration?.retention.enabled === true && { retentionDays: configuration.retention.days })
        },
        this.clock.now()
      )
      deliveries.push(await this.chatsAtWork.run(delivery.chat, () => this.send(delivery, sending)))
    }
    return deliveries
  }

  /**
   * Sends the unsent messages of one delivery in order, saving each id at once, and stops at the first that fails; a passing failure leaves
   * the rest to the queue's next try. A delivery that was taken down is left alone, and so is one whose last message stayed unanswered,
   * unless its user asks: the resend then sends what comes after that message.
   */
  private async send(delivery: Delivery, { lastTry, byUser }: Sending): Promise<Delivery> {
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
    return saveAs()
  }

  private async save(delivery: Delivery): Promise<Delivery> {
    const now = this.clock.now()
    const out = delivery.state === DELIVERY_STATE.Delivered || delivery.state === DELIVERY_STATE.Partly
    const saved = { ...delivery, ...(out && delivery.deliveredAt === undefined && { deliveredAt: now }) }
    await this.deliveries.save(saved, now)
    return saved
  }

  private async takeDown(runId: string): Promise<void> {
    for (const delivery of await this.deliveries.ofRun(runId)) {
      if (delivery.state !== DELIVERY_STATE.Deleted) await this.delete(delivery)
    }
  }

  /** Deletes the messages of a delivery that went out, and marks it deleted. */
  private async delete(delivery: Delivery): Promise<void> {
    const token = await this.secrets.tokenOf(delivery.botId, delivery.destinationId)
    if (token === null) return
    for (const message of delivery.messages) {
      if (message.id !== undefined) await this.network.delete(token, delivery.chat, message.id)
    }
    await this.deliveries.save(
      { ...delivery, state: DELIVERY_STATE.Deleted, deletedAt: this.clock.now() },
      this.clock.now()
    )
  }
}
