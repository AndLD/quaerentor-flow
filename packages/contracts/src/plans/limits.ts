import { z } from 'zod'

// What a user's plan lets them do, and how much of it they have used (task 12.4, product specification "Plans and limits").

const count = z.number().int().nonnegative()

/** The one way to say that a limit of a user has no number (task 13.18): never a very large one. */
export const UNLIMITED = 'unlimited'

/** A limit: how many, or none that is counted. */
export const limitSchema = z.union([count, z.literal(UNLIMITED)])
export type Limit = z.infer<typeof limitSchema>

/** The limits that hold for a user: their plan's, each raised where an admin raised it for them. */
export const limitsSchema = z.strictObject({
  bots: limitSchema,
  topicsPerBot: limitSchema,
  runsPer24Hours: limitSchema,
  fixedItemsPerBot: limitSchema,
  retentionDays: limitSchema,
  /** The tests of the editor of the data requests in 24 hours. */
  dataRequestTestsPerDay: limitSchema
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
