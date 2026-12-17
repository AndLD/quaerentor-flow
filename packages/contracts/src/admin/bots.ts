import { z } from 'zod'
import { botSchema } from '../bots/bot.js'
import { botConfigurationSchema } from '../bots/bot-configuration.js'

// Every bot in the admin area (task 13.4): the list with a search, a bot's page read-only, and its pause, resume and run now.

/** How many bots a page of the list holds. */
export const ADMIN_BOTS_PAGE_SIZE = 20

/** The longest search the list takes. */
export const LONGEST_BOT_SEARCH = 100

/** The place in the list after which the next page begins: the newest bot is first, and the id breaks a tie of two. */
export const adminBotCursorSchema = z.strictObject({ createdAt: z.iso.datetime(), id: z.uuid() })

/** A search of the list, by a body so that an email is in no address and no log of one; the page after a cursor. */
export const adminBotSearchSchema = z.strictObject({
  /** Part of the bot's name or of its owner's email, or the whole id of the bot or of the owner; none lists every bot. */
  search: z.string().trim().max(LONGEST_BOT_SEARCH).optional(),
  after: adminBotCursorSchema.optional()
})

/** A bot as the admin list shows it, with its owner. */
export const adminBotSchema = botSchema
  .pick({ id: true, name: true, state: true, pauseReason: true, version: true, updatedAt: true })
  .extend({
    /** The runner group whose runners take the bot's runs. */
    runnerGroup: z.string(),
    owner: z.object({ id: z.uuid(), email: z.string().nullable() }),
    createdAt: z.iso.datetime()
  })

export const adminBotListSchema = z.object({
  bots: z.array(adminBotSchema),
  /** The cursor of the next page; none on the last one. */
  next: adminBotCursorSchema.nullable()
})

/** A bot's page: the bot and its newest configuration, read-only (the tokens are never part of it). */
export const adminBotDetailSchema = z.object({ bot: adminBotSchema, configuration: botConfigurationSchema })

export type AdminBotSearch = z.infer<typeof adminBotSearchSchema>
export type AdminBot = z.infer<typeof adminBotSchema>
export type AdminBotList = z.infer<typeof adminBotListSchema>
export type AdminBotDetail = z.infer<typeof adminBotDetailSchema>
