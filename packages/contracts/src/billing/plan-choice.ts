import { z } from 'zod'
import { limitSchema } from '../plans/limits.js'

// What a user chooses to keep active when their plan shrinks (task 17.9, billing "A smaller plan"): the bots, the topics and fixed items of each bot, and
// the guests of a shared bot. What is left out is paused, never deleted, and comes back when the plan allows it again.

const uniqueIds = <Item extends z.ZodType<string>>(item: Item): z.ZodArray<Item> => z.array(item).max(1000)

/** A fixed item of a topic, by the id its topic gives it, with a line to tell it by. */
export const planChoiceItemSchema = z.strictObject({ id: z.string(), label: z.string(), kept: z.boolean() })

export const planChoiceTopicSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  kept: z.boolean(),
  fixedItems: z.array(planChoiceItemSchema)
})

/** A guest of a shared bot, by the name they gave or the address with most of it hidden. */
export const planChoiceGuestSchema = z.strictObject({ userId: z.uuid(), label: z.string(), kept: z.boolean() })

/**
 * Where a bot stands in the choice: `active`, paused by the plan (`resting`: the service paused it, and it comes back when the plan allows it), or
 * paused by the user (`paused`: it stays paused, and takes no place of the plan's).
 */
export const PLAN_CHOICE_BOT_STATE = { Active: 'active', Resting: 'resting', Paused: 'paused' } as const

export const planChoiceBotSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  state: z.enum([PLAN_CHOICE_BOT_STATE.Active, PLAN_CHOICE_BOT_STATE.Resting, PLAN_CHOICE_BOT_STATE.Paused]),
  topics: z.array(planChoiceTopicSchema),
  guests: z.array(planChoiceGuestSchema)
})

/** The limits the choice is made within: a number each, or unlimited where the limit is (the guests are never unlimited). */
export const planChoiceLimitsSchema = z.strictObject({
  bots: limitSchema,
  topicsPerBot: limitSchema,
  fixedItemsPerBot: limitSchema,
  guestsPerBot: z.number().int().min(0)
})

/**
 * The choice of the signed-in user. `open` says that something is paused by the plan or waits for the choice, so that the page and the banners are shown;
 * `chosen` that the user made it (until then the service keeps the oldest bot, its first topics and the guests who came first).
 */
export const planChoiceSchema = z.strictObject({
  open: z.boolean(),
  chosen: z.boolean(),
  shrunkAt: z.iso.datetime().nullable(),
  limits: planChoiceLimitsSchema,
  bots: z.array(planChoiceBotSchema)
})

export type PlanChoice = z.infer<typeof planChoiceSchema>
export type PlanChoiceBot = z.infer<typeof planChoiceBotSchema>

/**
 * What the user keeps active, as the page sends it: the bots (as many as the plan allows), and for each bot kept the topics, the fixed items (as
 * `topicId/itemId`) and the guests. A bot kept and left out of a map keeps the service's default for it (the first topics and items, the guests who came first).
 */
export const savePlanChoiceSchema = z.strictObject({
  bots: uniqueIds(z.uuid()),
  topics: z.record(z.uuid(), uniqueIds(z.string().min(1).max(200))).default({}),
  fixedItems: z.record(z.uuid(), uniqueIds(z.string().min(1).max(400))).default({}),
  guests: z.record(z.uuid(), uniqueIds(z.uuid())).default({})
})

export type SavePlanChoice = z.infer<typeof savePlanChoiceSchema>

/** The id of a fixed item as the choice names it: its topic's id and its own. */
export const fixedItemRef = (topicId: string, itemId: string): string => `${topicId}/${itemId}`
