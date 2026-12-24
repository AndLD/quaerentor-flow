import type { BotLike, MyLikes } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { z } from 'zod'
import type { LibraryCounts } from './bots-library-store.js'
import { RequestWindow } from './request-window.js'

/** The token of `LibraryLikes` among the providers. */
export const LIBRARY_LIKES = Symbol('LibraryLikes')

/** How many presses of the thumb one user may make in a window, and how many questions of which bots they liked. */
export const LIKE_WRITES_PER_WINDOW = 60
export const LIKE_READS_PER_WINDOW = 240
export const LIKE_WINDOW_MS = 60_000

/** Why a like was not made or taken back. */
export const LIKE_FAILURE = {
  /** The bot is not public (or there is none): it is not told apart, whoever asks. */
  NotFound: 'not-found',
  /** The bot is the user's own, so their like counts for nothing and none is made. */
  OwnBot: 'own-bot',
  /** The user asks too often. */
  TooMany: 'too-many'
} as const
export type LikeFailure = (typeof LIKE_FAILURE)[keyof typeof LIKE_FAILURE]

/** The store of the likes. */
export interface LikesStore {
  /** The id of the user who owns the bot, when it is public by the one rule; nothing for any other bot. */
  ownerOfPublicBot(botId: string): Promise<string | null>
  /** Makes the like of the user, once: a like that exists is left as it is, however many ask at once. */
  add(userId: string, botId: string, at: Date): Promise<void>
  /** Takes the like away; none is no error. */
  remove(userId: string, botId: string): Promise<void>
  /** Of the bots that are public, those the user liked and those they own. */
  among(userId: string, botIds: readonly string[]): Promise<MyLikes>
}

const isId = (id: string): boolean => z.uuid().safeParse(id).success

/**
 * The likes of the bots library (task 25.5): a signed-in user likes a public bot once, and a second press takes it back. A bot that is not public
 * answers as one that does not exist, its owner's own like is refused (it counts for nothing), and a user who asks too often is turned away
 * (`RequestWindow`). Nobody is told who liked a bot: the answers hold the user's own state and the count.
 */
export class LibraryLikes {
  private readonly writes: RequestWindow
  private readonly reads: RequestWindow

  constructor(
    private readonly store: LikesStore,
    private readonly counts: Pick<LibraryCounts, 'of'>,
    private readonly clock: Clock
  ) {
    this.writes = new RequestWindow(clock, LIKE_WRITES_PER_WINDOW, LIKE_WINDOW_MS)
    this.reads = new RequestWindow(clock, LIKE_READS_PER_WINDOW, LIKE_WINDOW_MS)
  }

  async like(userId: string, botId: string): Promise<Result<BotLike, LikeFailure>> {
    if (!this.writes.allows(userId)) return failed(LIKE_FAILURE.TooMany)
    const owner = isId(botId) ? await this.store.ownerOfPublicBot(botId) : null
    if (owner === null) return failed(LIKE_FAILURE.NotFound)
    if (owner === userId) return failed(LIKE_FAILURE.OwnBot)
    await this.store.add(userId, botId, this.clock.now())
    return succeeded({ liked: true, likes: await this.likesOf(botId) })
  }

  async unlike(userId: string, botId: string): Promise<Result<BotLike, LikeFailure>> {
    if (!this.writes.allows(userId)) return failed(LIKE_FAILURE.TooMany)
    const owner = isId(botId) ? await this.store.ownerOfPublicBot(botId) : null
    if (owner === null) return failed(LIKE_FAILURE.NotFound)
    await this.store.remove(userId, botId)
    return succeeded({ liked: false, likes: await this.likesOf(botId) })
  }

  /** Which of the bots the user liked, and which are their own; bots that are not public are in neither. */
  async mine(userId: string, botIds: readonly string[]): Promise<Result<MyLikes, typeof LIKE_FAILURE.TooMany>> {
    if (!this.reads.allows(userId)) return failed(LIKE_FAILURE.TooMany)
    return succeeded(await this.store.among(userId, [...new Set(botIds.filter(isId))]))
  }

  private async likesOf(botId: string): Promise<number> {
    return (await this.counts.of([botId])).get(botId)?.likes ?? 0
  }
}
