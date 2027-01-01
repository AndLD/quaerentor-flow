import { z } from 'zod'
import { BOT_REVIEW_STATE, libraryDifferenceSchema, PUBLISH_BLOCK } from '../bots-library/bots-library.js'
import { tagSchema } from '../bots/tags.js'
import { landingLanguageSchema } from './landing-lists.js'
import { userTagSchema } from './user-tags.js'

// The bots library in the admin area (task 25.7): its bots with their counts, the block of a bot, its place among the promoted and on the landing
// page, and a user's right to publish. It is not the page of the library of sources (13.13), which holds the sources that bots read.

/** How many bots a page of the list holds. */
export const ADMIN_BOTS_LIBRARY_PAGE_SIZE = 20

/** The longest search the list takes. */
export const LONGEST_BOTS_LIBRARY_SEARCH = 100

/** The longest reason that an admin gives for a block or for a right taken: the owner reads it. */
export const LONGEST_LIBRARY_REASON = 300

/** The highest place that an admin gives a bot among the promoted; a lower number stands first. */
export const HIGHEST_LIBRARY_PLACE = 9999

/** Which bots the list shows: every one that is, or was, in the library, or only those in one state. */
export const ADMIN_BOTS_LIBRARY_SHOW = {
  /** Every bot that its user published, that an admin blocked or promoted, or that an admin marked for the landing page. */
  Listed: 'listed',
  /** The bots that everyone sees now (the one rule of the library). */
  Public: 'public',
  Blocked: 'blocked',
  /** Published by their users but not seen: a right taken, an account that cannot publish, a name missing. */
  Hidden: 'hidden',
  Promoted: 'promoted',
  /** The bots that are in a list of the landing page, whatever its language (I-234). */
  Landing: 'landing',
  /** The bots that wait for an admin's review before they are in the library, and those whose update waits (task 25.10, I-199). */
  Waiting: 'waiting',
  /** The approved bots whose snapshot was updated since the approval, with no review (task 25.10, I-199). */
  Changed: 'changed'
} as const
export type AdminBotsLibraryShow = (typeof ADMIN_BOTS_LIBRARY_SHOW)[keyof typeof ADMIN_BOTS_LIBRARY_SHOW]

/** How the list is ordered; the bots that tie come the newest published first. */
export const ADMIN_BOTS_LIBRARY_SORT = {
  Published: 'published',
  Likes: 'likes',
  Copies: 'copies',
  Copiers: 'copiers',
  /** By the place among the promoted, the lowest first, the bots that are not promoted last. */
  Promoted: 'promoted'
} as const
export type AdminBotsLibrarySort = (typeof ADMIN_BOTS_LIBRARY_SORT)[keyof typeof ADMIN_BOTS_LIBRARY_SORT]

/** Where a bot stands in the library, for the admins. */
export const ADMIN_LIBRARY_STATE = {
  /** Everyone sees it. */
  Public: 'public',
  Blocked: 'blocked',
  /** Its user published it, and something other than a block keeps it from being seen (`hiddenBy`). */
  Hidden: 'hidden',
  /** Its user did not publish it (or took it out); an admin set a place for it. */
  Unpublished: 'unpublished'
} as const
export type AdminLibraryState = (typeof ADMIN_LIBRARY_STATE)[keyof typeof ADMIN_LIBRARY_STATE]

/** What keeps a published bot from being seen, beside a block: the rules of the library, and the review (task 25.10). */
export const adminHiddenBySchema = z.enum([
  PUBLISH_BLOCK.UserMayNotPublish,
  PUBLISH_BLOCK.AuthorUnnamed,
  PUBLISH_BLOCK.AccountNotActive,
  'review'
])

/** A search of the list, by a body so that an email is in no address and no log of one. */
export const adminBotsLibrarySearchSchema = z.strictObject({
  /** Part of the bot's name or of its owner's email, or the whole id of the bot or of the owner; none lists every bot. */
  search: z.string().trim().max(LONGEST_BOTS_LIBRARY_SEARCH).optional(),
  show: z.enum(ADMIN_BOTS_LIBRARY_SHOW).optional(),
  sort: z.enum(ADMIN_BOTS_LIBRARY_SORT).optional(),
  /** Only the bots that hold this tag, in any case. */
  tag: tagSchema.optional(),
  /** The page to read, from 1; a page past the last is empty. */
  page: z.int().min(1).max(10_000).optional()
})

/** By which rule a bot came to wait: the value for the users without a paid plan, the one for those with a paid plan, or a rule by tags. */
export const REVIEW_BASIS = { Unpaid: 'unpaid', Paid: 'paid', Tags: 'tags' } as const
export type ReviewBasis = (typeof REVIEW_BASIS)[keyof typeof REVIEW_BASIS]
export const reviewBasisSchema = z.enum(REVIEW_BASIS)

/** The review of a bot as the admins read it (task 25.10): where it stands, and which rule asked for it. */
export const adminBotReviewSchema = z.object({
  state: z.enum(BOT_REVIEW_STATE),
  /** The reason of a rejection, none otherwise. */
  reason: z.string().nullable(),
  /** The rule that asked for the review when the user published; none for a bot that was never asked to wait. */
  basis: reviewBasisSchema.nullable(),
  /** For a rule by tags: its tags as they stand now; none when the rule was taken out meanwhile. */
  ruleTags: z.array(userTagSchema).nullable(),
  /** When the user asked to publish, and when an admin decided. */
  askedAt: z.iso.datetime().nullable(),
  decidedAt: z.iso.datetime().nullable(),
  /** The bot was approved and its snapshot was updated since, with no review (the update shows at once, I-199). */
  changedSinceApproval: z.boolean(),
  /**
   * An update waits (or a bot published again): the snapshot that waits is what the preview shows, and the public one stays public. `differences` is
   * what it differs in from the public one, none for a first publishing.
   */
  waitingAt: z.iso.datetime().nullable(),
  differences: z.array(libraryDifferenceSchema)
})
export type AdminBotReview = z.infer<typeof adminBotReviewSchema>

/** A bot of the list: who owns it, what its user published, what the admins set, and how it was liked and copied. */
export const adminLibraryBotSchema = z.object({
  botId: z.uuid(),
  name: z.string(),
  /** The owner, always, also when the bot is anonymous: the admins see what the public does not. */
  owner: z.object({ id: z.uuid(), email: z.string().nullable(), name: z.string().nullable() }),
  anonymous: z.boolean(),
  tags: z.array(z.string()),
  state: z.enum(ADMIN_LIBRARY_STATE),
  /** What keeps a published bot from being seen, beside a block; none for a bot that is seen or blocked. */
  hiddenBy: adminHiddenBySchema.nullable(),
  publishedAt: z.iso.datetime().nullable(),
  blockedAt: z.iso.datetime().nullable(),
  blockedReason: z.string().nullable(),
  /** The place among the promoted, none for a bot that is not promoted; a lower number stands first. */
  promotedOrder: z.int().nullable(),
  /** The languages whose list of the landing page holds the bot (task 25.8, I-234); none for a bot that is in no list. */
  landing: z.array(landingLanguageSchema),
  likes: z.int().nonnegative(),
  /** How many copies were made of the bot, and by how many users. */
  copies: z.int().nonnegative(),
  copiers: z.int().nonnegative(),
  /** How many times the buttons that join the channels that its owner chose to show were pressed, in all (I-243). */
  channelPresses: z.int().nonnegative(),
  review: adminBotReviewSchema,
  /**
   * The snapshot that the admin reads and decides on: the one that waits, else the public one; none for a bot with neither. A decision says it back, and is
   * refused when it is another by then (task 25.10, I-199).
   */
  snapshotId: z.uuid().nullable()
})

/** What the library holds, in figures: the bots in each state, and the sums of the counts of the public ones. */
export const adminBotsLibraryStatisticsSchema = z.object({
  public: z.int().nonnegative(),
  blocked: z.int().nonnegative(),
  hidden: z.int().nonnegative(),
  promoted: z.int().nonnegative(),
  landing: z.int().nonnegative(),
  /** The bots that wait for a review, and the approved ones changed since (task 25.10). */
  waiting: z.int().nonnegative(),
  changed: z.int().nonnegative(),
  likes: z.int().nonnegative(),
  copies: z.int().nonnegative(),
  copiers: z.int().nonnegative(),
  /** The presses of the buttons that join a channel, summed over the public bots (I-243): a count of presses, not of people who joined. */
  channelPresses: z.int().nonnegative()
})

export const adminBotsLibraryListSchema = z.object({
  bots: z.array(adminLibraryBotSchema),
  statistics: adminBotsLibraryStatisticsSchema,
  /** The bots that the search matches, over all the pages. */
  total: z.int().nonnegative(),
  page: z.int().min(1),
  pages: z.int().nonnegative()
})

/** The reason an admin gives for a block or for a right taken. */
export const libraryReasonSchema = z.strictObject({
  reason: z.string().trim().min(1).max(LONGEST_LIBRARY_REASON)
})

/**
 * What the admin read of a bot, which a decision on it says back (I-199): the snapshot (`snapshotId` of the bot) and when the last decision on it was made
 * (`decidedAt` of its review, none while there was none). A decision is refused when either is another by then, so that a snapshot that was made, or a
 * decision that another admin made, after the admin read the bot is never approved or rejected unread.
 */
export const readLibraryBotSchema = z.strictObject({
  snapshotId: z.uuid().nullable(),
  decidedAt: z.iso.datetime().nullable()
})
export type ReadLibraryBot = z.infer<typeof readLibraryBotSchema>

/** An approval of what was read. */
export const approveLibraryBotSchema = readLibraryBotSchema
export type ApproveLibraryBot = ReadLibraryBot

/** A rejection of what was read, with the reason that the user reads. */
export const rejectLibraryBotSchema = readLibraryBotSchema.extend({
  reason: z.string().trim().min(1).max(LONGEST_LIBRARY_REASON)
})
export type RejectLibraryBot = z.infer<typeof rejectLibraryBotSchema>

/** A place among the promoted. */
export const libraryPlaceSchema = z.strictObject({ order: z.int().min(1).max(HIGHEST_LIBRARY_PLACE) })

/** What an admin knows of a user's right to publish, and of the bots it hides. */
export const publishRightSchema = z.object({
  mayPublish: z.boolean(),
  /** The reason the admin gave when they took the right; none while the user holds it. */
  reason: z.string().nullable(),
  /** How many bots of the user are switched into the library, whether or not they are seen now. */
  publishedBots: z.int().nonnegative()
})

export type AdminBotsLibrarySearch = z.infer<typeof adminBotsLibrarySearchSchema>
export type AdminLibraryBot = z.infer<typeof adminLibraryBotSchema>
export type AdminBotsLibraryStatistics = z.infer<typeof adminBotsLibraryStatisticsSchema>
export type AdminBotsLibraryList = z.infer<typeof adminBotsLibraryListSchema>
export type LibraryReason = z.infer<typeof libraryReasonSchema>
export type LibraryPlace = z.infer<typeof libraryPlaceSchema>
export type PublishRight = z.infer<typeof publishRightSchema>
