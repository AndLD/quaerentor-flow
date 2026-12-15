import { z } from 'zod'

// What a user's plan lets them do, and how much of it they have used (task 12.4, product specification "Plans and limits").

const count = z.number().int().nonnegative()

/** The limits that hold for a user: their plan's, each raised where an admin raised it for them. */
export const limitsSchema = z.strictObject({
  bots: count,
  topicsPerBot: count,
  runsPer24Hours: count,
  fixedItemsPerBot: count,
  retentionDays: count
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
  runsLeft: count
})

export type Usage = z.infer<typeof usageSchema>
