import { z } from 'zod'
import { SOURCE_KIND } from '../bots/configuration-terms.js'
import { FEED_MISSING, FEED_STATE } from '../library/library.js'

// The search in the admin area (task 13.6): a bot's sources switched on and off, and the outlets of the library with their feeds, which an
// admin switches, searches, sets by hand and takes away.

/** How many outlets a page of the list holds. */
export const ADMIN_OUTLETS_PAGE_SIZE = 50

/** The longest search the list takes. */
export const LONGEST_OUTLET_SEARCH = 100

/** The longest address of a feed the form takes. */
export const LONGEST_FEED_ADDRESS = 2000

/** Which outlets the list keeps by their feed. */
export const OUTLET_FEED_FILTER = { Any: 'any', With: 'with', Without: 'without', Dead: 'dead' } as const
export type OutletFeedFilter = (typeof OUTLET_FEED_FILTER)[keyof typeof OUTLET_FEED_FILTER]

/** A search of the list: part of the domain, which outlets by their feed, and the page after the last domain of the one before. */
export const adminOutletSearchSchema = z.strictObject({
  search: z.string().trim().max(LONGEST_OUTLET_SEARCH).optional(),
  feed: z.enum(OUTLET_FEED_FILTER).optional(),
  after: z.string().max(LONGEST_FEED_ADDRESS).optional()
})

/** An outlet's feed: its address, whether the daily check found it answering, and whether an admin chose it. */
export const adminOutletFeedSchema = z.object({
  id: z.uuid(),
  address: z.string(),
  state: z.enum(FEED_STATE),
  /** Whether the daily check has read the feed at least once. */
  checked: z.boolean(),
  /** Chosen by an admin, so that no search replaces it. */
  byHand: z.boolean()
})

/** An outlet of the library as the admin sees it: its state, the bots that use it, how the runs fared with it, and its feed. */
export const adminOutletSchema = z.object({
  id: z.uuid(),
  domain: z.string(),
  /** Off is an outlet no run uses and none adds again. */
  on: z.boolean(),
  /** The bots whose set holds it. */
  bots: z.number().int().nonnegative(),
  /** Of those, the bots whose runs found it. */
  foundBy: z.number().int().nonnegative(),
  /** The runs that kept its items, of all the bots together. */
  keptRuns: z.number().int().nonnegative(),
  topics: z.array(z.string()),
  feed: adminOutletFeedSchema.nullable(),
  /** Why it has no feed, when a search or an admin settled it. */
  missing: z.enum(FEED_MISSING).nullable(),
  searchedAt: z.iso.datetime().nullable()
})

export const adminOutletListSchema = z.object({
  outlets: z.array(adminOutletSchema),
  /** The domain after which the next page begins; none on the last one. */
  next: z.string().nullable()
})

export const setOutletSchema = z.strictObject({ on: z.boolean() })

/** The address of the feed an admin chooses for an outlet: an HTTPS address. */
export const setOutletFeedSchema = z.strictObject({
  address: z.string().trim().min(1).max(LONGEST_FEED_ADDRESS)
})

/** The search of an outlet's feed is queued: a runner makes it, and the list shows its end. */
export const feedSearchQueuedSchema = z.object({ queued: z.literal(true) })

/** One source of a bot's search: its id and kind, whether it is on, and the feeds of one that reads feeds. */
export const adminBotSourceSchema = z.object({
  id: z.string(),
  kind: z.enum(SOURCE_KIND),
  enabled: z.boolean(),
  feeds: z.number().int().nonnegative()
})

export const adminBotSourcesSchema = z.object({ sources: z.array(adminBotSourceSchema) })

export const setBotSourceSchema = z.strictObject({ enabled: z.boolean() })

export type AdminOutletSearch = z.infer<typeof adminOutletSearchSchema>
export type AdminOutletFeed = z.infer<typeof adminOutletFeedSchema>
export type AdminOutlet = z.infer<typeof adminOutletSchema>
export type AdminOutletList = z.infer<typeof adminOutletListSchema>
export type SetOutlet = z.infer<typeof setOutletSchema>
export type SetOutletFeed = z.infer<typeof setOutletFeedSchema>
export type FeedSearchQueued = z.infer<typeof feedSearchQueuedSchema>
export type AdminBotSource = z.infer<typeof adminBotSourceSchema>
export type AdminBotSources = z.infer<typeof adminBotSourcesSchema>
export type SetBotSource = z.infer<typeof setBotSourceSchema>
