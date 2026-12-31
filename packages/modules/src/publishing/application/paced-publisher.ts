import { setTimeout as sleep } from 'node:timers/promises'
import { telegramTargetOf } from '@quaerentor/contracts'
import { type Clock, StopRequested, stopSignal, throwIfStopping } from '@quaerentor/kernel'
import type { DeliveryMessage } from '../domain/delivery.js'
import { MessageNotSent, type NetworkPublisher } from './network-publisher.js'

/** A wait, which a test passes over; one given a signal ends when it aborts, by rejecting. */
export type Pause = (ms: number, signal?: AbortSignal) => Promise<void>

export const sleepFor: Pause = (ms, signal) => sleep(ms, undefined, signal === undefined ? undefined : { signal })

/** Waits for `ms` unless the process stops meanwhile, which ends the work of the job at this point (I-249). */
async function restUnlessStopped(pause: Pause, ms: number): Promise<void> {
  const signal = stopSignal()
  try {
    await pause(ms, signal)
  } catch (error) {
    if (signal?.aborted === true) throw new StopRequested()
    throw error
  }
  throwIfStopping()
}

/** Telegram's limits of a bot's messages to one chat: about one a second, and twenty a minute to a group or a channel. */
export const MESSAGE_GAP_MS = 1100
export const GROUP_MESSAGES = 20
export const GROUP_WINDOW_MS = 60_000

/** The least gap between any two messages of one bot: Telegram takes about 30 a second, and the digest's bot writes to many chats. */
export const BOT_GAP_MS = 50

/** The tries of a message that Telegram asks to send later. */
const TRIES = 3

/** The longest wait that Telegram names which the runner waits out itself; a longer one is left to the queue's next try. */
const LONGEST_WAIT_MS = 60_000

/** A private chat's id is a number above zero; a group's and a channel's is below it, or a `@name`. */
const PRIVATE_CHAT = /^\d+$/

/**
 * Makes a sending again after the wait that `waitOf` reads from its failure, a few times over; a failure with no wait, or with one longer
 * than `longestMs`, is thrown as it is.
 */
export async function sendingAgain<Value>(
  send: () => Promise<Value>,
  pause: Pause,
  waitOf: (error: MessageNotSent) => number | undefined,
  longestMs: number
): Promise<Value> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await send()
    } catch (error) {
      const wait = error instanceof MessageNotSent ? waitOf(error) : undefined
      if (wait === undefined || attempt >= TRIES || wait > longestMs) throw error
      await pause(wait)
    }
  }
}

/**
 * A network that is written to no faster than Telegram allows (I-120): the messages of one bot to one chat are spaced, and a message that
 * Telegram refuses with the wait it names is sent again after it, so that a long post goes out whole and in order. The pace is each runner's
 * own; what another runner sends meanwhile is met by the wait that Telegram names.
 */
export class PacedPublisher implements NetworkPublisher {
  /** When the newest messages of each bot to each chat went, the oldest first. */
  private readonly sent = new Map<string, readonly number[]>()
  /** When each bot wrote last, to any chat. */
  private readonly lastOfBot = new Map<string, number>()

  constructor(
    private readonly network: NetworkPublisher,
    private readonly clock: Clock,
    private readonly pause: Pause
  ) {}

  send(token: string, chat: string, message: DeliveryMessage): Promise<number> {
    return sendingAgain(
      async () => {
        // The point where a stop is let in: no message goes out after it, and one that is out has its id saved before the next is asked for
        throwIfStopping()
        await this.turn(token, chat)
        return this.network.send(token, chat, message)
      },
      (ms) => restUnlessStopped(this.pause, ms),
      ({ retryAfterMs }) => retryAfterMs,
      LONGEST_WAIT_MS
    )
  }

  delete(token: string, chat: string, messageId: number): Promise<void> {
    return this.network.delete(token, chat, messageId)
  }

  /** Waits until the bot may write to the chat again, and counts the message that follows. */
  private async turn(token: string, chat: string): Promise<void> {
    const { chat: target } = telegramTargetOf(chat)
    // By the bot's id, not its token, and by the chat, not its topic: the topics of one group share the group's limit
    const [botId = token] = token.split(':')
    const key = `${botId}:${target}`
    const now = this.clock.now().getTime()
    const recent = (this.sent.get(key) ?? []).filter((at) => at > now - GROUP_WINDOW_MS)
    const last = recent.at(-1)
    const oldestOfFull = PRIVATE_CHAT.test(target) ? undefined : recent.at(-GROUP_MESSAGES)
    const ofBot = this.lastOfBot.get(botId)
    const openAt = Math.max(
      last === undefined ? now : last + MESSAGE_GAP_MS,
      ofBot === undefined ? now : ofBot + BOT_GAP_MS,
      oldestOfFull === undefined ? now : oldestOfFull + GROUP_WINDOW_MS
    )
    if (openAt > now) await restUnlessStopped(this.pause, openAt - now)
    const at = this.clock.now().getTime()
    this.sent.set(key, [...recent, at].slice(-GROUP_MESSAGES))
    this.lastOfBot.set(botId, at)
  }
}
