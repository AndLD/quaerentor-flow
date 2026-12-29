import type { BotConfiguration } from '@quaerentor/contracts'
import {
  type Logger,
  type RunTrigger as Trigger,
  type PostBlock,
  PostBlockKind,
  secretCleaner
} from '@quaerentor/kernel'
import { escapeHtml } from '../../writing/index.js'
import {
  DELIVERY_STATE,
  deliveryStateOf,
  type DeliveryMessage,
  isUnsent,
  stoppedUnanswered
} from '../domain/delivery.js'
import type { Delivery } from './delivery-repository.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from './network-publisher.js'

/** The waits before the service sends a waiting digest again: the service's bot limited, or not answering; about 16 hours in all. */
export const DIGEST_WAITS_MS: readonly number[] = [2, 5, 15, 30, 60, 120, 240, 480].map((minutes) => minutes * 60_000)

/** How long Telegram lets a bot delete a message of a private chat. */
export const DIGEST_DELETABLE_MS = 48 * 60 * 60_000

/** Why a delivery of the digest holds nothing, or only a part, as its run's page shows it. */
export const DIGEST_STOPPED = {
  NoServiceBot: 'the service has no Telegram bot',
  Closed: 'the service’s Telegram bot does not serve this account',
  NoChat: 'no private chat is joined',
  ChatChanged: 'the private chat of the account changed after a part of the post went out',
  TopicRefused: 'its topics are not served by the service’s Telegram bot',
  NotJudged: 'its topics could not be judged yet',
  TooOld: 'Telegram lets a message of a private chat be deleted for 48 hours only'
} as const

/** The bot's name above a digest's post: several bots of a user write to one chat. */
export const nameBlock = (name: string): PostBlock => ({
  kind: PostBlockKind.Lines,
  lines: [`<b>${escapeHtml(name)}</b>`]
})

/** The run a digest is of. */
export interface RunOfDigest {
  readonly userId: string
  readonly trigger: Trigger
}

/** Where the digest goes from and to: the service's Telegram bot and the users' chats with it. */
export interface DigestOutlet {
  /** The token of the service's Telegram bot, which the runners alone have; empty, the service has none. */
  readonly token: string
  /** The private chat that the user joined, if they did. */
  chatOf(userId: string): Promise<string | null>
  /** The user put the bot out of the chat. */
  left(chatId: string): Promise<void>
  /** Whether the digest of the run may go out by its topics (record 0013); it throws where they could not be judged. */
  topicsAllowed(run: RunOfDigest, configuration: BotConfiguration): Promise<boolean>
  /** Whether an admin closed what the service's bot sends for the user. */
  isClosed(userId: string): Promise<boolean>
}

/** A digest's delivery after a try, and whether it waits for another: the service's bot is limited or does not answer. */
export interface DigestSent {
  readonly delivery: Delivery
  readonly waiting: boolean
}

/** How a delivery is saved. */
export type SaveDelivery = (delivery: Delivery) => Promise<Delivery>

/**
 * The sending of a digest (task 21.13): a run's post sent to the user's private chat by the service's Telegram bot. A limit of Telegram
 * or a bot that does not answer makes the delivery wait and never fails it; a person who blocked the bot leaves the chat.
 */
export class DigestDelivery {
  constructor(
    private readonly outlet: DigestOutlet,
    private readonly network: NetworkPublisher,
    private readonly log: Logger,
    private readonly save: SaveDelivery
  ) {}

  /** Sends the unsent messages of one delivery in order; one that got no answer is sent on only when its user asks. */
  async send(
    run: RunOfDigest,
    configuration: BotConfiguration,
    delivery: Delivery,
    byUser: boolean
  ): Promise<DigestSent> {
    const { userId } = run
    const done = (saved: Delivery): DigestSent => ({ delivery: saved, waiting: false })
    if (delivery.state === DELIVERY_STATE.Deleted || !delivery.messages.some(isUnsent)) return done(delivery)
    if (!byUser && stoppedUnanswered(delivery.messages)) return done(delivery)
    const messages: DeliveryMessage[] = [...delivery.messages]
    let current = delivery
    const saveAs = async (reason?: string): Promise<Delivery> => {
      current = await this.save({ ...current, messages, state: deliveryStateOf(messages), error: reason })
      return current
    }
    const { token } = this.outlet
    if (token === '') return done(await saveAs(DIGEST_STOPPED.NoServiceBot))
    if (await this.outlet.isClosed(userId)) return done(await saveAs(DIGEST_STOPPED.Closed))
    const chat = await this.outlet.chatOf(userId)
    if (chat === null) return done(await saveAs(DIGEST_STOPPED.NoChat))
    const allowed = await this.allowed(run, configuration)
    if (allowed !== true) {
      // A topic that is not served stops the digest for good; a judgement that failed is made again later
      return { delivery: await saveAs(allowed), waiting: allowed === DIGEST_STOPPED.NotJudged }
    }
    // The ids of a chat's messages are of that chat: a post is not split between two
    const begun = messages.some((message) => message.id !== undefined || message.unknown === true)
    if (begun && delivery.privateChat !== chat) return done(await saveAs(DIGEST_STOPPED.ChatChanged))
    current = { ...current, privateChat: chat }
    const clean = secretCleaner([token])
    for (const [index, message] of messages.entries()) {
      if (!isUnsent(message)) continue
      try {
        messages[index] = { ...message, id: await this.network.send(token, chat, message) }
        await saveAs()
      } catch (error) {
        if (!(error instanceof MessageNotSent)) throw error
        const reason = clean(error.message)
        if (error.blocked) await this.outlet.left(chat)
        if (error.failure === SEND_FAILURE.Unanswered) messages[index] = { ...message, unknown: true }
        const waiting = !error.blocked && (error.failure === SEND_FAILURE.Passing || error.botRefused)
        this.log.warn(
          { runId: delivery.runId, destinationId: delivery.destinationId, reason, waiting },
          'a digest was not delivered'
        )
        return { delivery: await saveAs(reason), waiting }
      }
    }
    return done(await saveAs())
  }

  /** True where the digest may go out, and otherwise the reason it does not. */
  private allowed(run: RunOfDigest, configuration: BotConfiguration): Promise<true | string> {
    return digestAllowed(this.outlet, this.log, run, configuration)
  }
}

/** True where the post of a digest may go out by its topics (record 0013), and otherwise the reason it does not; a topic that could not be judged waits. */
export async function digestAllowed(
  outlet: Pick<DigestOutlet, 'topicsAllowed'>,
  log: Logger,
  run: RunOfDigest,
  configuration: BotConfiguration
): Promise<true | string> {
  try {
    return (await outlet.topicsAllowed(run, configuration)) || DIGEST_STOPPED.TopicRefused
  } catch (error) {
    log.warn({ error: error instanceof Error ? error.name : 'unknown' }, 'the topics of a digest were not judged')
    return DIGEST_STOPPED.NotJudged
  }
}
