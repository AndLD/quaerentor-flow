import { z } from 'zod'
import { reviewBasisSchema } from './bots-library.js'
import { userTagSchema } from './user-tags.js'

// The review before a bot is in the bots library (task 25.10): for whom it is on, set on the admins' page of the library. Off for everyone until an
// admin turns it on. A rule by tags stands above the two values by plan, and the first rule in the admin's order that fits a user holds.

/** The most rules by tags the page holds. */
export const MOST_REVIEW_RULES = 50

/** The most tags a rule names. */
export const MOST_TAGS_OF_A_REVIEW_RULE = 10

/** A rule as an admin saves it: the tags of its set (every one is asked of a user) and the value. A rule that has an id stays the same rule, whatever its place. */
export const reviewRuleInputSchema = z.strictObject({
  id: z.uuid().optional(),
  tagIds: z.array(z.uuid()).min(1).max(MOST_TAGS_OF_A_REVIEW_RULE),
  /** Whether the bots of the users it fits wait for a review. */
  review: z.boolean()
})

/** All the settings, saved at once: the two values by plan and the rules in their order. */
export const saveReviewSettingsSchema = z.strictObject({
  /** The `updatedAt` of the settings that the page read (none while nothing was saved): a save is refused when another admin saved since. */
  basedOn: z.iso.datetime().nullable(),
  /** For the users without a paid plan, and for those with one (any plan but the free one). */
  unpaid: z.boolean(),
  paid: z.boolean(),
  rules: z.array(reviewRuleInputSchema).max(MOST_REVIEW_RULES)
})

/** A rule as it stands. */
export const reviewRuleSchema = z.object({
  id: z.uuid(),
  tags: z.array(userTagSchema).min(1),
  review: z.boolean()
})

/** The settings as they stand, with the tags the page may choose from (the page of a role that does not see the users reads them here). */
export const reviewSettingsSchema = z.object({
  unpaid: z.boolean(),
  paid: z.boolean(),
  rules: z.array(reviewRuleSchema),
  availableTags: z.array(userTagSchema),
  updatedAt: z.iso.datetime().nullable()
})

/** Which value holds for a user now, and by which rule (the page of a user). */
export const reviewDecisionSchema = z.object({
  review: z.boolean(),
  basis: reviewBasisSchema,
  /** The rule by tags that holds, none when a value by plan does. */
  rule: reviewRuleSchema.nullable(),
  /** Whether the user's plan is a paid one, and the tags they hold: what the decision read. */
  paidPlan: z.boolean(),
  tags: z.array(userTagSchema)
})

export type ReviewRuleInput = z.infer<typeof reviewRuleInputSchema>
export type SaveReviewSettings = z.infer<typeof saveReviewSettingsSchema>
export type ReviewRule = z.infer<typeof reviewRuleSchema>
export type ReviewSettings = z.infer<typeof reviewSettingsSchema>
export type ReviewDecision = z.infer<typeof reviewDecisionSchema>
