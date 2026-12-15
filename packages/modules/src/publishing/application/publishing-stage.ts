import { PUBLISHING_ACTION, type PublishingAction } from '@quaerentor/contracts'
import { type Clock, type Logger, PassingFailure, RUN_STATE, secretCleaner, STAGE } from '@quaerentor/kernel'
import type { BotSecrets, Bots } from '../../bots/index.js'
import type { Runs, StoredRun } from '../../runs/index.js'
import type { Writings } from '../../writing/index.js'
import { DELIVERY_STATE, deliveryStateOf, type DeliveryMessage, isUnsent, messagesOf } from '../domain/delivery.js'
import { retentionCutoff } from '../domain/retention-cutoff.js'
import type { Delivery, DeliveryRepository } from './delivery-repository.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from './network-publisher.js'

/** The token of `PublishingStage` among the providers. */
export const PUBLISHING_STAGE = Symbol('PublishingStage')

/** The shortest retention period: the pass of the retention reads the deliveries at least this old. */
const SHORTEST_RETENTION_DAYS = 1

/**
 * The third stage of a run (0.1.0's publisher, per bot): each destination's post sent to its channel with the bot's own token, split by
 * Telegram's limits, its media first, every message id saved as soon as Telegram gives it, so that a job delivered again sends only the
 * messages that have none, and a message that got no answer in time is never sent again (record 0002, rule 3). It also sends again what a
 * post did not deliver, takes a post down, and deletes the posts past their bot's retention period.
 */
export class PublishingStage {
  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly secrets: BotSecrets,
    private readonly writings: Writings,
    private readonly deliveries: DeliveryRepository,
    private readonly network: NetworkPublisher,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async handle(runId: string, action: PublishingAction, lastTry: boolean): Promise<void> {
    if (action === PUBLISHING_ACTION.TakeDown) return this.takeDown(runId)
    const run =
      action === PUBLISHING_ACTION.Resend
        ? await this.runs.notDelivered(runId)
        : await this.runs.begin(runId, STAGE.Publishing)
    if (run === null) return
    try {
      const delivered = await this.deliver(run, lastTry)
      if (action === PUBLISHING_ACTION.Resend) {
        if (delivered) await this.runs.markPublished(runId)
      } else {
        await this.runs.complete(runId, STAGE.Publishing, delivered ? RUN_STATE.Published : RUN_STATE.NotDelivered)
      }
    } catch (error) {
      if (error instanceof PassingFailure) throw error
      if (action === PUBLISHING_ACTION.Publish) await this.runs.fail(runId, STAGE.Publishing, String(error))
      else throw error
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

  /** Sends what each destination's post has not sent; whether any destination's post went out whole or in part. */
  private async deliver(run: StoredRun, lastTry: boolean): Promise<boolean> {
    const configuration = await this.bots.configurationOf(run.botId, run.botVersion)
    let delivered = false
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
      const sent = await this.send(delivery, lastTry)
      delivered ||= sent.state === DELIVERY_STATE.Delivered || sent.state === DELIVERY_STATE.Partly
    }
    return delivered
  }

  /** Sends the unsent messages of one delivery in order, saving each id at once; a passing failure leaves the rest to the queue's next try. */
  private async send(delivery: Delivery, lastTry: boolean): Promise<Delivery> {
    const token = await this.secrets.tokenOf(delivery.botId, delivery.destinationId)
    if (token === null)
      return this.save({
        ...delivery,
        state: deliveryStateOf(delivery.messages),
        error: 'the destination has no token'
      })
    const clean = secretCleaner([token])
    const messages: DeliveryMessage[] = [...delivery.messages]
    for (const [index, message] of messages.entries()) {
      if (!isUnsent(message)) continue
      try {
        messages[index] = { ...message, id: await this.network.send(token, delivery.chat, message) }
        await this.save({ ...delivery, messages, state: deliveryStateOf(messages) })
      } catch (error) {
        if (!(error instanceof MessageNotSent)) throw error
        const reason = clean(error.message)
        if (error.failure === SEND_FAILURE.Unanswered) {
          messages[index] = { ...message, unknown: true }
          continue
        }
        const stopped = await this.save({ ...delivery, messages, state: deliveryStateOf(messages), error: reason })
        if (error.failure === SEND_FAILURE.Passing && !lastTry) throw new PassingFailure(reason, error.retryAfterMs)
        this.log.warn(
          { runId: delivery.runId, destinationId: delivery.destinationId, reason },
          'a post was not delivered'
        )
        return stopped
      }
    }
    return this.save({ ...delivery, messages, state: deliveryStateOf(messages) })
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
