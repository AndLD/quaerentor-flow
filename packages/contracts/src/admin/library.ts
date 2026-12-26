import { z } from 'zod'
import { FEED_STATE, LIBRARY_KIND, LIBRARY_VISIBILITY, libraryTagsSchema } from '../library/library.js'

// The review of the library in the admin area (task 13.13): the sources, the feeds and the outlets with their tags and their state, those
// that wait for an approval and the feeds that stopped answering; an admin approves or rejects an entry for the suggestions, and edits it.

/** How many entries a page of the list holds. */
export const ADMIN_LIBRARY_PAGE_SIZE = 50

/** The longest search the list takes. */
export const LONGEST_LIBRARY_SEARCH = 100

/** The longest name of an entry. */
export const LONGEST_ENTRY_NAME = 100

/** The longest address of an entry. */
export const LONGEST_ENTRY_ADDRESS = 2000

/** Which entries the list keeps by their state: those that wait for the review, approved ones, rejected ones, or the feeds that do not answer. */
export const LIBRARY_STATE_FILTER = {
  Any: 'any',
  Waiting: 'waiting',
  Approved: 'approved',
  Rejected: 'rejected',
  Dead: 'dead'
} as const
export type LibraryStateFilter = (typeof LIBRARY_STATE_FILTER)[keyof typeof LIBRARY_STATE_FILTER]

/** A search of the list: part of the address or the name, the kind and the state of the entries, and the page after the last entry of the one before. */
export const adminLibrarySearchSchema = z.strictObject({
  search: z.string().trim().max(LONGEST_LIBRARY_SEARCH).optional(),
  kind: z.enum(LIBRARY_KIND).optional(),
  state: z.enum(LIBRARY_STATE_FILTER).optional(),
  after: z.uuid().optional()
})

/** What the daily check knows of a feed: whether it answers, the checks it missed in a row and when it was read last. */
export const adminLibraryFeedSchema = z.object({
  state: z.enum(FEED_STATE),
  failedChecks: z.number().int().nonnegative(),
  /** None while the daily check has not read the feed. */
  checkedAt: z.iso.datetime().nullable()
})

/** An entry of the library as the admin sees it; those a user keeps private are not listed, and nobody is named as an author. */
export const adminLibraryEntrySchema = z.object({
  id: z.uuid(),
  kind: z.enum(LIBRARY_KIND),
  address: z.string(),
  name: z.string(),
  visibility: z.enum(LIBRARY_VISIBILITY),
  /** Whether a user added it, so that the review tells them. */
  byUser: z.boolean(),
  /** Whether the library suggests it to the bots now: approved, or chosen by several different users, each in a bot that is no copy of a public bot, and not a feed that is dead. */
  suggested: z.boolean(),
  tags: libraryTagsSchema.nullable(),
  /** The state of a feed; none for a domain or an outlet. */
  feed: adminLibraryFeedSchema.nullable(),
  /** The bots whose set holds it. */
  bots: z.number().int().nonnegative(),
  reviewedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime()
})

export const adminLibraryListSchema = z.object({
  entries: z.array(adminLibraryEntrySchema),
  /** The id of the entry after which the next page begins; none on the last one. */
  next: z.uuid().nullable()
})

/** The review of an entry: approved for the suggestions, or rejected. */
export const reviewLibraryEntrySchema = z.strictObject({ approved: z.boolean() })

/** An edit of an entry: any of its name, its address (not an outlet's) and its tags, which are set whole. */
export const editLibraryEntrySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(LONGEST_ENTRY_NAME).optional(),
    address: z.string().trim().min(1).max(LONGEST_ENTRY_ADDRESS).optional(),
    tags: libraryTagsSchema.optional()
  })
  .refine((change) => Object.keys(change).length > 0, { error: 'Nothing to change' })

export type AdminLibrarySearch = z.infer<typeof adminLibrarySearchSchema>
export type AdminLibraryFeed = z.infer<typeof adminLibraryFeedSchema>
export type AdminLibraryEntry = z.infer<typeof adminLibraryEntrySchema>
export type AdminLibraryList = z.infer<typeof adminLibraryListSchema>
export type ReviewLibraryEntry = z.infer<typeof reviewLibraryEntrySchema>
export type EditLibraryEntry = z.infer<typeof editLibraryEntrySchema>
