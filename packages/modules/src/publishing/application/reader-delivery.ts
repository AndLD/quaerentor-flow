import type { BotConfiguration } from '@quaerentor/contracts'
import {
  type Clock,
  describeError,
  type Logger,
  PassingFailure,
  type ReaderFeed,
  secretCleaner
} from '@quaerentor/kernel'
import {
  DELIVERY_STATE,
  deliveryStateOf,
  type DeliveryMessage,
  isUnsent,
  stoppedUnanswered
} from '../domain/delivery.js'
import type { Delivery, ReaderDeliveryRepository } from './delivery-repository.js'
import { DIGEST_STOPPED, digestAllowed, type DigestOutlet, type RunOfDigest } from './digest-delivery.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from './network-publisher.js'

/** The run whose post goes to the readers of its bot. */
export interface RunOfReaders extends RunOfDigest {
  readonly id: string
  readonly botId: string
}

/** The post to send: the destination it was written for, and its messages, the same for every reader. */
export interface PostForReaders {
  readonly destinationId: string
  readonly messages: readonly DeliveryMessage[]
}

/** The readers' deliveries after a try, and whether one of them waits for another: Telegram limited the service's bot, or did not answer. */
export interface ReadersSent {
  readonly deliveries: readonly Delivery[]
  readonly waiting: boolean
}

/**
 * The sending of a run's post to the readers of its bot (task 27.2): the post is the one that was written once for the digest, and each reader's
 * chat has a delivery of its own, so that a break or a try again sends nothing twice. The rule of who may have readers is read at each try, the
 * readers are fixed when the first try begins, and a chat that fails never fails the run or holds back the others.
 */
export class ReaderDelivery {
  constructor(
    private readonly feed: ReaderFeed,
    private readonly outlet: DigestOutlet,
    private readonly network: NetworkPublisher,
    private readonly log: Logger,
    private readonly rows: ReaderDeliveryRepository,
    private readonly clock: Clock
  ) {}

  /**
   * Sends the unsent messages of every reader's delivery, message by message across the readers, so that each chat gets its own in order and
   * the pace of the service's bot is shared. `ownerChat` is the owner's own chat where it gets this post too: that chat is written once, by
   * the digest. A reader who is not one now, or a post the rule holds back, is sent nothing.
   */
  async send(
    run: RunOfReaders,
    configuration: BotConfiguration,
    post: PostForReaders,
    ownerChat: string | null,
    byUser: boolean
  ): Promise<ReadersSent> {
    const hold = async (why: string): Promise<ReadersSent> => {
      await this.rows.hold({ runId: run.id, botId: run.botId }, why, this.clock.now())
      return { deliveries: await this.rows.ofRun(run.id), waiting: why === DIGEST_STOPPED.NotJudged }
    }
    const { token } = this.outlet
    if (token === '') return hold(DIGEST_STOPPED.NoServiceBot)
    if (await this.outlet.isClosed(run.userId)) return hold(DIGEST_STOPPED.Closed)
    // The rule is read again here, at each send: a permission taken or a switch to the service's keys holds from the next try
    const audience = await this.feed.audienceOf(run.botId, run.userId)
    if (audience.held !== undefined) return hold(audience.held)
    const before = await this.rows.stateOf(run.id)
    if (audience.readers.length === 0 && before?.taken !== true) return { deliveries: [], waiting: false }
    const allowed = await digestAllowed(this.outlet, this.log, run, configuration)
    if (allowed !== true) return hold(allowed)
    const now = this.clock.now()
    const taken = await this.rows.take(
      { runId: run.id, botId: run.botId, destinationId: post.destinationId },
      // The owner's own chat is written once, by the digest: a reader who is that chat too is not written to twice
      audience.readers.filter((reader) => reader !== ownerChat),
      post.messages,
      now
    )
    if (before?.held !== undefined) await this.rows.hold({ runId: run.id, botId: run.botId }, undefined, now)
    const current = new Set(audience.readers)
    const work = taken.filter(
      (delivery) =>
        delivery.reader !== undefined &&
        current.has(delivery.reader) &&
        delivery.reader !== ownerChat &&
        delivery.state !== DELIVERY_STATE.Deleted &&
        delivery.messages.some(isUnsent) &&
        (byUser || !stoppedUnanswered(delivery.messages))
    )
    const waiting = await this.sendAll(run, work, token)
    return { deliveries: await this.rows.ofRun(run.id), waiting }
  }

  /** Sends the unsent messages round by round, the first message to every reader, then the second; whether one of them waits. */
  private async sendAll(run: RunOfReaders, work: readonly Delivery[], token: string): Promise<boolean> {
    const clean = secretCleaner([token])
    const held = new Map(
      work.map((delivery) => [delivery.reader ?? '', { delivery, messages: [...delivery.messages] }])
    )
    const failed = new Set<string>()
    let waiting = false
    let refused = false
    const rounds = Math.max(0, ...work.map(({ messages }) => messages.length))
    for (let index = 0; index < rounds && !refused; index += 1) {
      for (const [reader, entry] of held) {
        const message = entry.messages[index]
        if (failed.has(reader) || message === undefined || !isUnsent(message)) continue
        const saveAs = (reason?: string): Promise<void> =>
          this.save({
            ...entry.delivery,
            messages: entry.messages,
            state: deliveryStateOf(entry.messages),
            error: reason
          })
        try {
          entry.messages[index] = { ...message, id: await this.network.send(token, reader, message) }
          await saveAs()
        } catch (error) {
          // A job that is to be tried again, as the runner stopping is, goes on; any other failure is of this chat alone
          if (error instanceof PassingFailure) throw error
          failed.add(reader)
          if (!(error instanceof MessageNotSent)) {
            // An answer that could not be read: the message may have gone out, so it is never sent again
            entry.messages[index] = { ...message, unknown: true }
            this.log.warn(
              { runId: run.id, destinationId: entry.delivery.destinationId, error: describeError(error) },
              'the answer of Telegram to a reader’s message was not understood'
            )
            await saveAs('Telegram’s answer could not be read')
            continue
          }
          const reason = clean(error.message)
          // A person who blocked the service's bot is out of every chat of it: the reader is stopped, by the way the leaving takes
          if (error.blocked) await this.outlet.left(reader)
          if (error.failure === SEND_FAILURE.Unanswered) entry.messages[index] = { ...message, unknown: true }
          const passing = !error.blocked && (error.failure === SEND_FAILURE.Passing || error.botRefused)
          waiting ||= passing
          // Every later message fails the same when the network refuses the bot itself
          refused ||= error.botRefused
          // No reader is named in the log: the run and what came of it
          this.log.warn(
            { runId: run.id, destinationId: entry.delivery.destinationId, reason, waiting: passing },
            'a post was not delivered to a reader'
          )
          await saveAs(reason)
          if (refused) break
        }
      }
    }
    return waiting
  }

  private async save(delivery: Delivery): Promise<void> {
    const now = this.clock.now()
    const out = delivery.state === DELIVERY_STATE.Delivered || delivery.state === DELIVERY_STATE.Partly
    await this.rows.save({ ...delivery, ...(out && delivery.deliveredAt === undefined && { deliveredAt: now }) }, now)
  }
}
