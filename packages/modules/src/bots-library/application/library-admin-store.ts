import type { AdminBotsLibraryShow, BotReviewState, ReviewBasis, UserTag } from '@quaerentor/contracts'
import type { BotSnapshots } from './bots-library-store.js'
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
  readonly reviewReason: string | null
  /** Which value of the review asked for it, and the rule by tags with its tags as they stand (none when the rule was taken out). */
  readonly reviewBasis: ReviewBasis | null
  readonly reviewRule: { readonly id: string; readonly tags: readonly UserTag[] } | null
  readonly reviewAskedAt: Date | null
  readonly reviewedAt: Date | null
  /**
   * The snapshot of an approved bot, or of one that has a place among the promoted or on the landing page, was updated by its user since an admin approved it,
   * gave it the place or looked again, with no update waiting (I-199, I-208). An automatic update (I-203) never marks. A bot that is not approved is marked
   * only while it is public: the list reads that from its state.
   */
  readonly changedSinceApproval: boolean
  /** The snapshots of the bot that matter to the review: the public one, and the one that waits (an update, or a publishing that no admin read yet). */
  readonly snapshots: BotSnapshots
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
  /** The bots that wait for a review, and the approved ones changed since. */
  readonly waiting: number
  readonly changed: number
}

/** The two marks whose author is told (I-200). */
export const MARK_NOTICE = { Promoted: 'promoted', Landing: 'landing' } as const
export type MarkNotice = (typeof MARK_NOTICE)[keyof typeof MARK_NOTICE]

/** How long after a notice of a mark the same mark, set again, tells no one. */
export const MARK_NOTICE_PAUSE_MS = 24 * 60 * 60 * 1000

/** What a write of the admins did. */
export const LIBRARY_WRITE = {
  Changed: 'changed',
  /** A place was set on a bot that had none: the one change among the places that its author may be told of (I-200). */
  Placed: 'placed',
  Unchanged: 'unchanged',
  Missing: 'missing'
} as const
export type LibraryWrite = (typeof LIBRARY_WRITE)[keyof typeof LIBRARY_WRITE]

/** What a decision on a review did: made, a look at an approved bot that changed, nothing (a repeat), or why not. */
export const REVIEW_WRITE = {
  Approved: 'approved',
  Rejected: 'rejected',
  /** An approved bot that was changed was looked at again: it is no longer marked. */
  Looked: 'looked',
  Unchanged: 'unchanged',
  /** The bot was never asked to wait (or an approved one is rejected): there is nothing to decide. */
  NotWaiting: 'not-waiting',
  /** The snapshot or the last decision is not the one the admin read, so it is not decided on unread. */
  Stale: 'stale',
  Missing: 'missing'
} as const
export type ReviewWrite = (typeof REVIEW_WRITE)[keyof typeof REVIEW_WRITE]

/** What the admin read of a bot, which a decision says back: the snapshot, and when the last decision on it was made (I-199). */
export interface AdminRead {
  readonly snapshotId: string | null
  readonly decidedAt: Date | null
}

/** What a decision did, and the keys of the pictures that it left with no snapshot to show them. */
export interface ReviewDecided {
  readonly write: ReviewWrite
  readonly released: readonly string[]
  /** An approval made an update public, replacing the public snapshot (and not a first publishing): the sites that the runs found meanwhile follow it (I-211). */
  readonly update?: true
}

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
  /**
   * Takes the right to tell the author of a bot of a mark that was just set (I-200): true, and the day of the notice is kept, when the author was
   * not told of that mark in the day before `at`; false when they were, so a mark set again within a day tells no one.
   */
  claimMarkNotice(botId: string, mark: MarkNotice, at: Date): Promise<boolean>
  /**
   * Approves the snapshot of a bot that waits (a first publishing, or an update: it becomes the public one, and the public one becomes an earlier
   * one), or marks an approved bot whose snapshot was updated since as looked at again; only if the snapshot that waits (else the public one) is `read.snapshotId` and the last decision is `read.decidedAt`. Gives the keys of
   * the pictures that no snapshot shows any more.
   */
  approve(botId: string, at: Date, read: AdminRead): Promise<ReviewDecided>
  /**
   * Rejects what waits, with a reason: a first publishing is rejected (the bot is not public until it is asked for again), an update is dropped and the
   * public snapshot stays public; unchanged for a first publishing rejected already.
   */
  reject(botId: string, reason: string, at: Date, read: AdminRead): Promise<ReviewDecided>
  /** The owner of a bot that its user published and that is not deleted: who the preview of the bot is read for. */
  ownerOf(botId: string): Promise<string | null>
  /** The right of a user to publish; nothing when there is no such user. */
  rightOf(userId: string): Promise<PublishRightRecord | null>
  /** Takes the right of a user with a reason, or gives it back (`reason` none); unchanged when it is so already. */
  setRight(userId: string, reason: string | null): Promise<LibraryWrite>
}
