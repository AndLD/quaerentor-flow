import { OWN_FAULT, type OwnFault } from '@quaerentor/kernel'
import type { DeliveryMessage } from '../domain/delivery.js'

/** Why the network did not take a message. */
export const SEND_FAILURE = {
  /** It may take it later: a limit of requests, an overload. */
  Passing: 'passing',
  /** It never will: the token or the channel is refused. */
  Lasting: 'lasting',
  /** No answer in time: the message may have gone out. */
  Unanswered: 'unanswered'
} as const
export type SendFailure = (typeof SEND_FAILURE)[keyof typeof SEND_FAILURE]

/** A message the network did not take, and why; it never holds the token. */
export class MessageNotSent extends Error {
  constructor(
    readonly failure: SendFailure,
    reason: string,
    readonly retryAfterMs?: number,
    /** Whether the network refused the bot's token, or the bot's rights in the channel: every later post fails too. */
    readonly accessLost = false,
    /** Whether the network says the receiver put the bot out, as a person who blocked it. */
    readonly blocked = false,
    /** Whether the network refused the token itself: the bot is revoked or blocked by the network. */
    readonly botRefused = false
  ) {
    super(reason)
    this.name = 'MessageNotSent'
  }

  /** The channel refused the bot, its token or its rights, or put it out: the user's own setup, which is no incident (task 18.3). */
  get fault(): OwnFault | undefined {
    return this.accessLost || this.botRefused || this.blocked ? OWN_FAULT.ChannelRefused : undefined
  }
}

/** A social network that publishes a bot's messages with its own token (record 0002's `NetworkPublisher`: Telegram now). */
export interface NetworkPublisher {
  /** The id of the message sent; throws `MessageNotSent`. */
  send(token: string, chat: string, message: DeliveryMessage): Promise<number>
  /** Deletes a message; one already gone is no failure. Throws `MessageNotSent`. */
  delete(token: string, chat: string, messageId: number): Promise<void>
}
