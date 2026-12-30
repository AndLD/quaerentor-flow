import { z } from 'zod'
import { scheduleSchema } from '../bots/bot-configuration.js'
import { guestsPerBotSchema, limitsSchema, sentenceLengthSchema } from '../plans/limits.js'

// The defaults of the service in the admin area (task 13.14): the schedule a new bot starts with, and the limits of the plans. A change applies
// to the next bot made and the next limit read; no bot that exists is changed.

/** The most a limit of a plan may be set to: a number from 0, never unlimited (the product's plans and limits, Presets and unlimited limits). */
export const MOST_PLAN_LIMIT = 100_000

const planLimit = z.number().int('must be a whole number').nonnegative('must not be below 0').max(MOST_PLAN_LIMIT)

/** The limits of one plan, each a number. */
export const planLimitsSchema = z.strictObject({
  bots: planLimit,
  topicsPerBot: planLimit,
  runsPer24Hours: planLimit,
  fixedItemsPerBot: planLimit,
  retentionDays: planLimit,
  dataRequestTestsPerDay: planLimit,
  /** From the shortest sentence that is taken to the most that the contract holds; it has no unlimited (I-227). */
  sentenceLength: sentenceLengthSchema,
  /** From none to the most that the contract holds; it has no unlimited (task 22.5). */
  guestsPerBot: guestsPerBotSchema
})

/** The reason a new bot's search services are refused when none is on: a new bot whose user has no key would have nothing to search. */
export const LAST_SEARCH_SERVICE = 'at least one search service must stay on, or a new bot would have nothing to search'

/**
 * The search services that need no key, each on or off in a new bot (28.7). One stays on, since a new bot whose user has no key would have nothing to
 * search. A source that is off still stands in the new bot's card of sources, switched off.
 */
export const newBotSearchSchema = z
  .strictObject({ googleNews: z.boolean(), bingNews: z.boolean() })
  .refine(({ googleNews, bingNews }) => googleNews || bingNews, { error: LAST_SEARCH_SERVICE })

/** What a new bot starts with until an admin changes it: Google News on, Bing News off. */
export const DEFAULT_NEW_BOT_SEARCH: NewBotSearch = { googleNews: true, bingNews: false }

/** The defaults as they hold now: the schedule of a new bot, the search services it starts with, and the plans that the store has with their limits. */
export const serviceDefaultsSchema = z.strictObject({
  schedule: scheduleSchema,
  newBotSearch: newBotSearchSchema,
  plans: z.array(z.strictObject({ id: z.string(), limits: limitsSchema }))
})

/** What a change of the defaults answers. */
export const defaultsChangedSchema = z.strictObject({ changed: z.literal(true) })

export type NewBotSearch = z.infer<typeof newBotSearchSchema>
export type PlanLimits = z.infer<typeof planLimitsSchema>
export type ServiceDefaults = z.infer<typeof serviceDefaultsSchema>
export type DefaultsChanged = z.infer<typeof defaultsChangedSchema>
