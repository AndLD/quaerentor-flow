import { BOT_STATE, PAUSE_REASON } from '@quaerentor/contracts'
import { type Clock, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import type { Bots } from './bots.js'

/** A bot that has the digest (task 21.13), as the sweep reads it. */
export interface DigestBot {
  readonly botId: string
  readonly userId: string
  readonly name: string
  readonly state: string
  readonly pauseReason: string | null
  /** Whether the digest is the bot's only destination. */
  readonly digestOnly: boolean
  /** Whether the bot's user has a private chat with the service's bot joined. */
  readonly joined: boolean
  /** How many active readers the bot has (task 27.2), who are other chats it can reach; none where the store does not say. */
  readonly readers?: number
}

/** What the sweep reads of the store. */
export interface DigestBots {
  /** The bots, not deleted, whose only destination is the digest or which the sweep paused for want of a chat. */
  digestBots(): Promise<DigestBot[]>
  /** The users with a bot that has the digest among its destinations. */
  usersWithDigest(): Promise<string[]>
}

/** What the sweep did. */
export interface DigestSweep {
  readonly paused: number
  readonly resumed: number
}

/** The name of the notice that the digests wait, for a user. */
export const DIGESTS_WAITING = 'digests-waiting'

/**
 * The digest's chats (task 21.13): a bot whose only destination is the digest has nowhere to publish once its user leaves the private chat
 * (`/stop`, a block of the service's bot, the website, an erased account), so it is paused and its user told; joining again brings it back. A reader
 * is a chat of the bot too (task 27.2): such a bot works while one chat can be reached.
 * And the users of a digest are told while Telegram does not take the service's bot.
 */
export class DigestChats {
  constructor(
    private readonly store: DigestBots,
    private readonly bots: Pick<Bots, 'pauseWithoutChat' | 'resumeWithChat'>,
    private readonly notifier: Notifier,
    private readonly clock: Clock,
    /** Whether an owner may have readers now (task 27.2): the readers of a bot count as chats it reaches only while they do. */
    private readonly readersAllowed: (ownerId: string) => Promise<boolean> = () => Promise.resolve(false)
  ) {}

  /** Whether one of the bot's chats can be reached: its user's own, or a reader's while the owner may have readers. */
  private async reaches(bot: DigestBot): Promise<boolean> {
    return bot.joined || ((bot.readers ?? 0) > 0 && (await this.readersAllowed(bot.userId)))
  }

  async sweep(): Promise<DigestSweep> {
    let paused = 0
    let resumed = 0
    for (const bot of await this.store.digestBots()) {
      const reaches = await this.reaches(bot)
      if (bot.state === BOT_STATE.Active && bot.digestOnly && !reaches) {
        await this.bots.pauseWithoutChat(bot.botId)
        await this.notifier.tell(bot.userId, {
          kind: NOTIFICATION_KIND.BotPausedNoChat,
          params: { botId: bot.botId, botName: bot.name },
          key: `${NOTIFICATION_KIND.BotPausedNoChat}:${bot.botId}:${String(this.clock.now().getTime())}`
        })
        paused += 1
      } else if (
        bot.state === BOT_STATE.Paused &&
        bot.pauseReason === PAUSE_REASON.NoChat &&
        (reaches || !bot.digestOnly)
      ) {
        await this.bots.resumeWithChat(bot.botId)
        resumed += 1
      }
    }
    return { paused, resumed }
  }

  /** Tells the users of a digest, once, while the service's Telegram bot is not taken by Telegram, and that it is again, by not telling. */
  async serviceBot(down: boolean): Promise<void> {
    for (const userId of await this.store.usersWithDigest()) {
      if (down) {
        await this.notifier.tellOngoing(userId, DIGESTS_WAITING, { kind: NOTIFICATION_KIND.DigestsWaiting })
      } else {
        await this.notifier.settle(userId, DIGESTS_WAITING)
      }
    }
  }
}
