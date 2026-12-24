import type { AdminBotsLibraryShow, BotReviewState } from '@quaerentor/contracts'
import type { OwnerFacts } from './public-rule.js'

/** A bot of the bots library as the admins read it: the profile's facts that the page shows, and its owner's. */
export interface AdminLibraryRecord {
  readonly botId: string
  readonly name: string
  readonly owner: { readonly id: string; readonly email: string | null; readonly name: string | null }
  readonly ownerFacts: OwnerFacts
  /** The tags of the bot, as keys (in lower case). */
  readonly tags: readonly string[]
  readonly published: boolean
  readonly publishedAt: Date | null
  readonly anonymous: boolean
  readonly blockedAt: Date | null
  readonly blockedReason: string | null
  readonly promotedOrder: number | null
  readonly landingOrder: number | null
  readonly review: BotReviewState
}

/** What the list needs of a bot to sort and to cut pages before it reads the bots of one page. */
export interface AdminLibraryKey {
  readonly botId: string
  readonly publishedAt: Date | null
  readonly promotedOrder: number | null
  readonly landingOrder: number | null
}

/** What the list is asked to find, before the counts sort it. */
export interface AdminLibraryFilter {
  /** Part of a bot's name or of its owner's email, or the whole id of the bot or of the owner. */
  readonly search: string
  readonly show: AdminBotsLibraryShow
  /** The tag as a key, none for any bot. */
  readonly tagKey: string | null
}

/** How many bots are in each state, and which are public (whose counts are summed). */
export interface AdminLibraryFigures {
  readonly publicIds: readonly string[]
  readonly blocked: number
  readonly hidden: number
  readonly promoted: number
  readonly landing: number
}

/** What a write of the admins did. */
export const LIBRARY_WRITE = { Changed: 'changed', Unchanged: 'unchanged', Missing: 'missing' } as const
export type LibraryWrite = (typeof LIBRARY_WRITE)[keyof typeof LIBRARY_WRITE]

/** A user as the right to publish reads them. */
export interface PublishRightRecord {
  readonly mayPublish: boolean
  readonly reason: string | null
  /** The bots of the user that are switched into the library, deleted ones left out. */
  readonly publishedBots: number
}

/** The store of the admin's bots library (task 25.7): it reads every listed bot, and writes what the admins set on a profile and on a user. */
export interface LibraryAdminStore {
  /** The keys of the listed bots that match the filter (those that were published, blocked, promoted or marked, and are not deleted). */
  keys(filter: AdminLibraryFilter): Promise<readonly AdminLibraryKey[]>
  /** The bots of these ids that have a profile and are not deleted, in no order. */
  records(botIds: readonly string[]): Promise<readonly AdminLibraryRecord[]>
  /** The bots in each state, whatever the search. */
  figures(): Promise<AdminLibraryFigures>
  /** Blocks a bot that has a profile, or ends the block (`reason` none); unchanged when the bot is blocked (or not) already. */
  setBlock(botId: string, reason: string | null, at: Date): Promise<LibraryWrite>
  /** Sets the place of a bot among the promoted, or takes it out (`order` none). */
  setPromotion(botId: string, order: number | null, at: Date): Promise<LibraryWrite>
  /** Sets the place of a bot on the landing page, or takes the mark away (`order` none). */
  setLanding(botId: string, order: number | null, at: Date): Promise<LibraryWrite>
  /** The right of a user to publish; nothing when there is no such user. */
  rightOf(userId: string): Promise<PublishRightRecord | null>
  /** Takes the right of a user with a reason, or gives it back (`reason` none); unchanged when it is so already. */
  setRight(userId: string, reason: string | null): Promise<LibraryWrite>
}
