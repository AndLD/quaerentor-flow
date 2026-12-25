import { type PublicRun } from '@quaerentor/contracts'
import { dayOf } from './public-view.js'
import { channelWords, publicPostText } from './public-post.js'

/** The token of `LibraryRuns` among the providers. */
export const LIBRARY_RUNS = Symbol('LibraryRuns')

/** How many runs the page of a bot lists. */
export const PUBLIC_RUN_COUNT = 5

/** A run of a bot that published a post, as the store reads it: the facts that the public view of it is made of, and the channels its post went to. */
export interface StoredPublicRun {
  readonly startedAt: Date
  readonly found: number
  readonly taken: number
  /** The text messages of the post that a channel got, in Telegram's HTML as they were sent. */
  readonly messages: readonly string[]
  /** The run was made with settings that are not those the page shows: an earlier snapshot's (I-199). */
  readonly earlier: boolean
  /** Every channel the run's deliveries named, whatever became of each: words that a text of the post may hold. */
  readonly channels: readonly string[]
}

/**
 * What the bots library reads of a bot's runs (task 25.4). A run counts only when its bot's schedule or its user started it (never a preview, a
 * test or a test of a channel).
 */
export interface LibraryRuns {
  /**
   * When the newest finished run of each bot started that was made with published settings; a bot that never ran so is not in the map. `including` is
   * the fingerprint of settings that are counted too, for the preview of a bot's owner or of an admin, who read the bot as it would be.
   */
  lastRunOf(botIds: readonly string[], including?: string): Promise<ReadonlyMap<string, Date>>
  /**
   * The newest runs of a bot whose post a channel got and that was not taken down: never a post that waits for review, was discarded, expired
   * or reached no channel, and never one that a private chat got; and only those made with published settings (I-199). `current` is the fingerprint
   * of the settings the page shows: a run made with others is `earlier`, and those settings count as published, for a preview. At most `limit`, the
   * newest first.
   */
  publishedRuns(botId: string, limit: number, current: string): Promise<readonly StoredPublicRun[]>
  /** How many posts of the bot since `since` were made with settings that are not published: the owner is told that they are not shown. */
  hiddenCount(botId: string, since: Date): Promise<number>
}

/** A run as everyone reads it: its day, its counts and its post, cleaned. */
export function publicRunOf(
  { startedAt, found, taken, messages, channels, earlier }: StoredPublicRun,
  configuredChannels: readonly string[]
): PublicRun {
  const words = channelWords([...channels, ...configuredChannels])
  return {
    day: dayOf(startedAt),
    found,
    taken,
    post: messages.map((message) => publicPostText(message, words)).filter((message) => message.trim() !== ''),
    earlier
  }
}
