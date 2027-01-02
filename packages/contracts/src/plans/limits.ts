import { GUESTS_PER_BOT, SENTENCE_LENGTH, UNLIMITED } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { publicPricesSchema } from './prices.js'

// What a user's plan lets them do, and how much of it they have used (task 12.4, product specification "Plans and limits").

const count = z.number().int().nonnegative()

/** A limit: how many, or `unlimited` (task 13.18), which the domain and the contracts say the one way. */
export const limitSchema = z.union([count, z.literal(UNLIMITED)])

/** A length of the sentence: a whole number from the shortest sentence that is taken to the most that the contract holds. */
export const sentenceLengthSchema = z.number().int().min(SENTENCE_LENGTH.min).max(SENTENCE_LENGTH.max)

/** The people a bot is shared with at once: a whole number from none to the most that the contract holds. */
export const guestsPerBotSchema = z.number().int().min(GUESTS_PER_BOT.min).max(GUESTS_PER_BOT.max)

/** The limits that hold for a user: their plan's, each raised where an admin raised it for them. */
export const limitsSchema = z.strictObject({
  bots: limitSchema,
  topicsPerBot: limitSchema,
  runsPer24Hours: limitSchema,
  fixedItemsPerBot: limitSchema,
  retentionDays: limitSchema,
  /** The tests of the editor of the data requests in 24 hours. */
  dataRequestTestsPerDay: limitSchema,
  /** The longest sentence that a bot is set up from, in characters; never unlimited. */
  sentenceLength: sentenceLengthSchema,
  /** The people that a bot of the user may be shared with at once, the invitations that wait counted (task 22.5); never unlimited. */
  guestsPerBot: guestsPerBotSchema
})

export type Limits = z.infer<typeof limitsSchema>

/** The signed-in user's limits and what they use of them: the runs are those of the rolling 24 hours. */
export const usageSchema = z.strictObject({
  /** The id of the user's plan. */
  plan: z.string(),
  limits: limitsSchema,
  botsUsed: count,
  runsUsed: count,
  /** The runs the user may still start now; never below zero. */
  runsLeft: limitSchema
})

export type Usage = z.infer<typeof usageSchema>

/** A plan as the pages of the website show it: its id and name, the limits it gives (task 14.7) and the prices of its periods (task 17.2). */
export const planSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  limits: limitsSchema,
  prices: publicPricesSchema
})

export type Plan = z.infer<typeof planSchema>

/** The plans the service defines, in the order the website shows them; open to everyone. */
export const plansSchema = z.strictObject({ plans: z.array(planSchema) })

export type Plans = z.infer<typeof plansSchema>
