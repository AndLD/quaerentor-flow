import { z } from 'zod'
import { botSchema } from '../bots/bot.js'
import { botVersionDetailSchema, botVersionPageSchema, botVersionSummarySchema } from '../bots/bot-history.js'
import { reviewRulesSchema } from '../bots/bot-configuration.js'
import { DELIVERY_STATE, RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel/terms'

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

/**
 * What an admin's page of a bot shows of its newest configuration (I-216), field by field and nothing else: no address of a source, no search
 * query, no note to the model and no data request of the user (the tokens never are). A field that joins the configuration later is not sent
 * until it is named here; the schema is strict, so that the module cannot hand it the configuration as it is.
 */
export const adminBotConfigurationSchema = z.strictObject({
  /** The names of the topics, and the item limit of each that has one. */
  topics: z.array(z.strictObject({ name: z.string(), itemLimit: z.int().positive().optional() })),
  tags: z.array(z.string()),
  /** The channel of each destination. */
  channels: z.array(z.string()),
  /** The most items one post lists. */
  itemLimit: z.int().positive(),
  schedule: z.strictObject({ times: z.array(z.string()) }),
  timeZone: z.string(),
  reviewBeforePublishing: z.boolean(),
  reviewRules: reviewRulesSchema,
  /** How many fixed items the topics hold in all: their requests and queries are not shown. */
  fixedItems: z.int().nonnegative()
})

/** A bot's page: the bot and what its newest configuration shows, read-only. */
export const adminBotDetailSchema = z.strictObject({ bot: adminBotSchema, configuration: adminBotConfigurationSchema })

export type AdminBotSearch = z.infer<typeof adminBotSearchSchema>
export type AdminBot = z.infer<typeof adminBotSchema>
export type AdminBotList = z.infer<typeof adminBotListSchema>
export type AdminBotConfiguration = z.infer<typeof adminBotConfigurationSchema>
export type AdminBotDetail = z.infer<typeof adminBotDetailSchema>

/** How long an admin has to confirm a run that was shown to them for clearing, in minutes. */
export const CLEARING_CONFIRMATION_MINUTES = 10

/** The answer to a request to clear a run: what the admin confirms, by asking again with `confirm`. */
export const clearRunRequestSchema = z.strictObject({ confirm: z.boolean().optional() })

/** What clearing a run takes: the run, its post in each destination, what it kept and the outlets it added, those that go and those that stay. */
export const runToClearSchema = z.object({
  runId: z.uuid(),
  state: z.enum(RUN_STATE),
  trigger: z.enum(RUN_TRIGGER),
  createdAt: z.iso.datetime(),
  /** No run of the bot started after it. */
  isNewest: z.boolean(),
  posts: z.array(
    z.object({
      destinationId: z.string(),
      channel: z.string(),
      state: z.enum(DELIVERY_STATE),
      /** The messages of the post that are in the channel now. */
      messages: z.int().nonnegative()
    })
  ),
  candidates: z.int().nonnegative(),
  items: z.int().nonnegative(),
  outlets: z.object({ goes: z.array(z.string()), stays: z.array(z.string()) })
})

/** What the request did: showed the run, or began to clear it (its messages come down, then its data goes, in the runner's next seconds). */
export const clearRunAnswerSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('shown'), shown: runToClearSchema }),
  z.object({ outcome: z.literal('queued'), runId: z.uuid() })
])

export type ClearRunRequest = z.infer<typeof clearRunRequestSchema>
export type RunToClear = z.infer<typeof runToClearSchema>
export type ClearRunAnswer = z.infer<typeof clearRunAnswerSchema>

// The history of a bot's versions in the admin area (I-205): the table and the comparison of the user's page (I-204), and who made a version that an admin made.

/** The admin who made a version, by the audit log: none for a version that no entry of it names with certainty. Shown here and never to the bot's user. */
export const versionAdminSchema = z.strictObject({ id: z.uuid(), email: z.string().nullable() })
export type VersionAdmin = z.infer<typeof versionAdminSchema>

/** A version as a row of the admin's table. */
export const adminBotVersionSummarySchema = botVersionSummarySchema.extend({ admin: versionAdminSchema.nullable() })
export type AdminBotVersionSummary = z.infer<typeof adminBotVersionSummarySchema>

export const adminBotVersionPageSchema = botVersionPageSchema.extend({
  versions: z.array(adminBotVersionSummarySchema)
})
export type AdminBotVersionPage = z.infer<typeof adminBotVersionPageSchema>

/** One version opened for the admin: the address of a source that its user keeps private is never in it, a line or a site says only that it is private. */
export const adminBotVersionDetailSchema = botVersionDetailSchema.extend({ admin: versionAdminSchema.nullable() })
export type AdminBotVersionDetail = z.infer<typeof adminBotVersionDetailSchema>
