/** Why the posts of a bot go to none of its readers, though it has some: what the readers' rule says (phase 27). */
export const READERS_HELD = {
  /** The bot's owner is not an admin with the permission for readers. */
  NoPermission: 'no-permission',
  /** An admin put the bot's owner on the service's keys: the posts go to the owner's own chat alone. */
  ServiceKeys: 'service-keys'
} as const
export type ReadersHeld = (typeof READERS_HELD)[keyof typeof READERS_HELD]

/** The readers a bot's post may go to now. */
export interface ReaderAudience {
  /** Telegram's ids of the active readers; none where the posts are held back. */
  readonly readers: readonly string[]
  /** Why the readers get nothing, where the bot has them and the rule says no. */
  readonly held?: ReadersHeld
}

/**
 * The readers of a bot at the moment of a question, with the rule of who may have them applied (phase 27): asked by the stages of a run, which
 * send nothing to a reader on their own reading of the permission or of the keys.
 */
export interface ReaderFeed {
  audienceOf(botId: string, ownerId: string): Promise<ReaderAudience>
}

/** A feed with no reader at all, which the processes that serve none use. */
export const NO_READERS: ReaderFeed = { audienceOf: () => Promise.resolve({ readers: [] }) }
