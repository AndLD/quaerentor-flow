import { z } from 'zod'
import { CHANGE_ITEM_KEY, VERSION_AREA } from './version-changes.js'

// The history of a bot's versions (I-204): a table of them, newest first and in pages, and one version opened to what each place of the settings was and is.
// What a version holds beside the settings (its maker, its sources, its list of changes) is I-202's; the comparison with the version before it is
// `configurationChangesOf`, one place for the cabinet's page, the admin's (I-205) and the library's list of differences.

/**
 * Whether a user may see the history of their own bot's versions (I-222). It is closed for now and stays for the admins, in the admin area: while it is `false` the
 * link on the bot's page is gone, the two pages answer as pages that do not exist, and the user's routes answer as for a bot that is not there. One change opens
 * all of it again. The versions are written as before, and the admin's history does not read this.
 */
export const BOT_HISTORY_FOR_USERS: boolean = false

/** The highest version number that the store holds (a 32-bit integer): a number above it is no version. */
export const MAX_VERSION_NUMBER = 2_147_483_647

/** How many versions a page of the table holds. */
export const BOT_VERSIONS_PAGE_SIZE = 20

/**
 * Who made a version, as the page tells it: its user, an admin in the user's name, or the service by itself (the sites that a run found). A version with no
 * list of changes was made before the maker was kept (or by `0.2.7`), and the store says "user" for it by a default, so nothing is claimed: `unknown`.
 */
export const VERSION_MAKER = { User: 'user', Admin: 'admin', Service: 'service', Unknown: 'unknown' } as const
export type VersionMaker = (typeof VERSION_MAKER)[keyof typeof VERSION_MAKER]

/**
 * Whom of a bot's guests a user's version is by (task 22.5): a guest who has access still, or one who has not (they left, were taken off, or their account was
 * erased), which the page says as "a former guest" and nothing more of them. A version of the owner's own says none.
 */
export const VERSION_GUEST = { Guest: 'guest', Former: 'former_guest' } as const
export type VersionGuest = (typeof VERSION_GUEST)[keyof typeof VERSION_GUEST]

export const versionAreaSchema = z.enum(VERSION_AREA)

export const changeItemSchema = z.strictObject({
  key: z.enum(CHANGE_ITEM_KEY),
  value: z.string(),
  private: z.literal(true).optional(),
  more: z.literal(true).optional()
})

export const areaChangeSchema = z.strictObject({
  area: versionAreaSchema,
  removed: z.array(changeItemSchema),
  added: z.array(changeItemSchema),
  reordered: z.literal(true).optional()
})

/** A version of a bot as a row of the table. */
export const botVersionSummarySchema = z.strictObject({
  version: z.number().int().positive(),
  at: z.iso.datetime(),
  maker: z.enum(VERSION_MAKER),
  /** Set where a guest of the bot made the version; a former guest where their access is gone. None for the owner's own. */
  byGuest: z.enum(VERSION_GUEST).nullable().optional(),
  /** The first version of the bot, which changes nothing over a version before it. */
  first: z.boolean(),
  /** What it changed, by place; none for the first, and none that is known for a version that cannot be read. */
  areas: z.array(versionAreaSchema),
  /** The settings of this version or of the one before cannot be read by this version of the service: what changed is not told. */
  unreadable: z.boolean()
})
export type BotVersionSummary = z.infer<typeof botVersionSummarySchema>

export const botVersionSearchSchema = z.strictObject({
  /** The version after which (below it) the page begins, from the `next` of the page before. */
  after: z.number().int().positive().max(MAX_VERSION_NUMBER).optional()
})
export type BotVersionSearch = z.infer<typeof botVersionSearchSchema>

export const botVersionPageSchema = z.object({
  versions: z.array(botVersionSummarySchema),
  /** The version to ask the next page after; none on the last page. */
  next: z.number().int().positive().nullable()
})
export type BotVersionPage = z.infer<typeof botVersionPageSchema>

/** A site that a version added or took away: where it stands, whether its user keeps it private, and the run that found it when a run did. */
export const versionSiteSchema = z.strictObject({
  kind: z.string(),
  address: z.string(),
  private: z.boolean(),
  runId: z.string().nullable()
})
export type VersionSite = z.infer<typeof versionSiteSchema>

/** One version opened: what each place that changed was before it and is after it. */
export const botVersionDetailSchema = botVersionSummarySchema.extend({
  changes: z.array(areaChangeSchema),
  /** The sites that it added and took away; known only for a version that kept its list of changes. */
  sites: z.strictObject({ known: z.boolean(), added: z.array(versionSiteSchema), removed: z.array(versionSiteSchema) }),
  /** The version before it that can be opened, none for the first. */
  previous: z.number().int().positive().nullable()
})
export type BotVersionDetail = z.infer<typeof botVersionDetailSchema>
