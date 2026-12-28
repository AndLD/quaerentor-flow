import { z } from 'zod'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'

// The page of the readers of a bot in the admin area (task 27.3): the list of the Telegram accounts joined to the service's bot, the
// invitation links to make, copy and cancel, what an admin does with a reader, and the clean-up of the records that stay after a stop.

/** The languages of what the service's bot says to a reader: the service's own, as a bot's are. */
export const readerLanguageSchema = z.enum(BOT_LANGUAGE)
export type ReaderLanguageCode = z.infer<typeof readerLanguageSchema>

/** How many readers a page of the list holds. */
export const ADMIN_READERS_PAGE_SIZE = 20

/** The longest search the list takes. */
export const LONGEST_READER_SEARCH = 100

/** The fewest and the most days the clean-up of the stopped and the removed may wait. */
export const READER_CLEANUP_DAYS = { Default: 30, Fewest: 1, Most: 3650 } as const

/**
 * Where a person stands in the list: `active` gets posts, `stopped` stopped by themselves (a block, `/stop`, the cabinet's leaving), `removed` was
 * removed by an admin, and `none` joined their own chat and pressed Start by no invitation, so they are no reader yet.
 */
export const ADMIN_READER_STATE = { Active: 'active', Stopped: 'stopped', Removed: 'removed', None: 'none' } as const
export type AdminReaderState = (typeof ADMIN_READER_STATE)[keyof typeof ADMIN_READER_STATE]

/** What the store's bigint holds. */
const LARGEST_TELEGRAM_ID = 9_223_372_036_854_775_807n

/** Telegram's numeric id of a person, as the path and the list carry it (a number of up to 19 digits: it never is a nickname). */
export const readerIdSchema = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((id) => !/^\d{1,19}$/.test(id) || BigInt(id) <= LARGEST_TELEGRAM_ID)

/** The place in the list after which the next page begins: the newest first, and Telegram's id breaks a tie of two. */
export const readerCursorSchema = z.strictObject({ at: z.iso.datetime(), id: readerIdSchema })

/** A search of the list, by a body so that a name is in no address and no log of one; the page after a cursor. */
export const readerSearchSchema = z.strictObject({
  /** Part of the nickname or the name, a whole Telegram id, or part of the account's email for an admin who may read emails; none lists everyone. */
  search: z.string().trim().max(LONGEST_READER_SEARCH).optional(),
  /** Only those with an account of the service, or only those without. */
  account: z.enum(['with', 'without']).optional(),
  /** Only the readers of this bot. */
  botId: z.uuid().optional(),
  /** Only this account (the way from a user's page). */
  accountId: z.uuid().optional(),
  state: z.enum(ADMIN_READER_STATE).optional(),
  after: readerCursorSchema.optional()
})

/** A bot a reader gets. */
export const readerBotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The language of the bot's posts; none for a bot not saved since the language was kept. */
  language: readerLanguageSchema.nullable()
})

/** A person of the list: a reader, or an account that joined its own chat and is no reader yet. */
export const adminReaderSchema = z.object({
  telegramId: readerIdSchema,
  /** A label that may be missing, change or pass to another person: nothing is found or sent by it. */
  nickname: z.string().nullable(),
  name: z.string(),
  language: readerLanguageSchema,
  /** The language is the account's, which an admin does not change here. */
  languageOfAccount: z.boolean(),
  state: z.enum(ADMIN_READER_STATE),
  /** A removed person who pressed Start again. */
  wantsBack: z.boolean(),
  /** A removed person who also stopped by themselves while they were removed: "Add back" makes them a stopped reader, not an active one. */
  stoppedWhileRemoved: z.boolean(),
  /** Since when: the Start by an invitation, or the joining of the chat for a person who is no reader. */
  since: z.iso.datetime(),
  /** When they stopped or were removed. */
  stateAt: z.iso.datetime().nullable(),
  bots: z.array(readerBotSchema),
  /** The account joined to the chat, if any; the email only for an admin who may read the users. */
  account: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

export const adminReaderListSchema = z.object({
  readers: z.array(adminReaderSchema),
  /** The cursor of the next page; none on the last one. */
  next: readerCursorSchema.nullable()
})

/** A bot the admin may give readers to: their own, not deleted. */
export const readerBotOptionSchema = readerBotSchema
export const readerBotOptionListSchema = z.object({
  bots: z.array(readerBotOptionSchema),
  /** The language of the admin's own pages, which a link for the service begins with. */
  language: readerLanguageSchema
})

/** An invitation link as the list shows it: never its code. */
export const readerLinkSchema = z.object({
  id: z.uuid(),
  botId: z.uuid().nullable(),
  botName: z.string().nullable(),
  /** The bot of the link was deleted: the link lets no one in. */
  botDeleted: z.boolean(),
  language: readerLanguageSchema,
  /** The language of the bot's posts now, for the warning that the two differ. */
  botLanguage: readerLanguageSchema.nullable(),
  madeBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  cancelledAt: z.iso.datetime().nullable(),
  /** How many people came by it. */
  came: z.number().int().nonnegative()
})
export const readerLinkListSchema = z.object({ links: z.array(readerLinkSchema) })

/** A link with the two addresses to copy: straight to Telegram, and through the website's page. */
export const shownReaderLinkSchema = readerLinkSchema.extend({
  telegramUrl: z.string(),
  siteUrl: z.string()
})

/** A link to make: for a bot, or for the service when none; the language is the reader's. */
export const makeReaderLinkSchema = z.strictObject({
  botId: z.uuid().optional(),
  language: readerLanguageSchema
})

/** A link that was cancelled: nobody new comes in by it, and those who came stay. */
export const readerLinkCancelledSchema = z.object({ cancelled: z.literal(true) })

/** The language of a reader's messages. */
export const changeReaderLanguageSchema = z.strictObject({ language: readerLanguageSchema })

/** A reader that was deleted. */
export const readerDeletedSchema = z.object({ deleted: z.literal(true) })

/** The clean-up of the records of the stopped and the removed: off until an admin turns it on, and the days after which a record is deleted. */
export const readerCleanupSchema = z.strictObject({
  enabled: z.boolean(),
  days: z.number().int().min(READER_CLEANUP_DAYS.Fewest).max(READER_CLEANUP_DAYS.Most)
})
export const readerSettingsSchema = z.object({ cleanup: readerCleanupSchema })

export type ReaderSearch = z.infer<typeof readerSearchSchema>
export type ReaderCursor = z.infer<typeof readerCursorSchema>
export type ReaderBot = z.infer<typeof readerBotSchema>
export type AdminReader = z.infer<typeof adminReaderSchema>
export type AdminReaderList = z.infer<typeof adminReaderListSchema>
export type ReaderBotOptionList = z.infer<typeof readerBotOptionListSchema>
export type ReaderLink = z.infer<typeof readerLinkSchema>
export type ReaderLinkList = z.infer<typeof readerLinkListSchema>
export type ShownReaderLink = z.infer<typeof shownReaderLinkSchema>
export type MakeReaderLink = z.infer<typeof makeReaderLinkSchema>
export type ChangeReaderLanguage = z.infer<typeof changeReaderLanguageSchema>
export type ReaderCleanup = z.infer<typeof readerCleanupSchema>
export type ReaderSettings = z.infer<typeof readerSettingsSchema>
