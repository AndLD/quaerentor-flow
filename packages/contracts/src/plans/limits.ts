import { UNLIMITED } from '@quaerentor/kernel/terms'
import { z } from 'zod'

// What a user's plan lets them do, and how much of it they have used (task 12.4, product specification "Plans and limits").

const count = z.number().int().nonnegative()

/** A limit: how many, or `unlimited` (task 13.18), which the domain and the contracts say the one way. */
export const limitSchema = z.union([count, z.literal(UNLIMITED)])

/**
 * The length of the sentence that a bot is set up from, in characters (I-227): `default` is what every plan starts with, `max` is the most
 * that any plan, user or preset may have and the most that the API takes of anyone. Unlike the other limits it has no `unlimited`.
 */
export const SENTENCE_LENGTH = { min: 3, default: 500, max: 4000 } as const

/** A length of the sentence: a whole number from the shortest sentence that is taken to the most that the contract holds. */
export const sentenceLengthSchema = z.number().int().min(SENTENCE_LENGTH.min).max(SENTENCE_LENGTH.max)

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
  sentenceLength: sentenceLengthSchema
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

/** A plan as the pages of the website show it: its id and the limits it gives (task 14.7). */
export const planSchema = z.strictObject({
  id: z.string(),
  limits: limitsSchema
})

export type Plan = z.infer<typeof planSchema>

/** The plans the service defines, in the order the website shows them; open to everyone. */
export const plansSchema = z.strictObject({ plans: z.array(planSchema) })

export type Plans = z.infer<typeof plansSchema>
