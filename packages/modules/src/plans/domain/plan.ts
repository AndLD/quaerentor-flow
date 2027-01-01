import { GUESTS_PER_BOT, SENTENCE_LENGTH } from '@quaerentor/kernel'
import { atMost, larger, type Limit, UNLIMITED } from './limit.js'

/** The limits of a plan, each by the name the errors and the pages use (the product's plans and limits). */
export const LIMIT = {
  Bots: 'bots',
  TopicsPerBot: 'topicsPerBot',
  RunsPer24Hours: 'runsPer24Hours',
  FixedItemsPerBot: 'fixedItemsPerBot',
  RetentionDays: 'retentionDays',
  /** The tests of the editor of the data requests in 24 hours (task 11.10). */
  DataRequestTestsPerDay: 'dataRequestTestsPerDay',
  /** The longest sentence that a bot is set up from, in characters (I-227). */
  SentenceLength: 'sentenceLength',
  /** The people a bot may be shared with at once, the invitations that wait counted (task 22.5). */
  GuestsPerBot: 'guestsPerBot'
} as const

export type LimitName = (typeof LIMIT)[keyof typeof LIMIT]

/** The limits of a bot's own shape, which a change of a bot may pass; the runs and the number of bots are counted elsewhere. */
export type BotShapeLimit = Extract<
  LimitName,
  typeof LIMIT.TopicsPerBot | typeof LIMIT.FixedItemsPerBot | typeof LIMIT.RetentionDays
>

/**
 * The limits that are a number between two bounds and never unlimited, each with its bounds: a plan, a user and a preset may hold no other
 * value (the contract refuses it), and a value read from the store that is not one is brought into them. Another limit of this kind, such as
 * the guests of a bot (22.5), is added here and nowhere else.
 */
export const BOUNDED_LIMITS: Readonly<Partial<Record<LimitName, { readonly min: number; readonly max: number }>>> = {
  [LIMIT.SentenceLength]: SENTENCE_LENGTH,
  [LIMIT.GuestsPerBot]: GUESTS_PER_BOT
}

/** Whether a value is a possible limit of this name: a number from 0, unlimited where the limit may be, else within its bounds. */
export function isLimitValue(name: LimitName, value: unknown): value is Limit {
  const bounds = BOUNDED_LIMITS[name]
  if (bounds === undefined) return value === UNLIMITED || (Number.isSafeInteger(value) && (value as number) >= 0)
  return Number.isInteger(value) && (value as number) >= bounds.min && (value as number) <= bounds.max
}

/** The limits of `BOUNDED_LIMITS`: a number each, never unlimited. */
export type BoundedLimitName = typeof LIMIT.SentenceLength | typeof LIMIT.GuestsPerBot

/** What a user may do: a number, or unlimited, for each limit; a number alone for the bounded ones. */
export type Limits = Readonly<Record<Exclude<LimitName, BoundedLimitName>, Limit> & Record<BoundedLimitName, number>>

/** Limits raised for one user, by a number or to unlimited: the ones an admin set, and no others. */
export type LimitOverride = Readonly<
  Partial<Record<Exclude<LimitName, BoundedLimitName>, Limit> & Record<BoundedLimitName, number>>
>

/** The plans of the service, by the id a user's record keeps. */
export const PLAN = { Free: 'free', Plus: 'plus', Pro: 'pro', Custom: 'custom' } as const

export type PlanId = (typeof PLAN)[keyof typeof PLAN]

/** The plans that cost nothing; any plan not in it is a paid one (a plan is added to `PLAN`, and here only if it is free). */
const FREE_PLANS: readonly string[] = [PLAN.Free]

/** Whether a plan is a paid one: any plan but a free one. The review of the bots library asks it (task 25.10). */
export const isPaidPlan = (plan: string): boolean => !FREE_PLANS.includes(plan)

/**
 * Whether a plan has a price that an admin sets on the page Plans: Plus and Pro. The custom plan (the card "Contact sales", task 17.10) is agreed
 * with each customer, so it has none, and neither has the free one.
 */
export const isPricedPlan = (plan: string): boolean => isPaidPlan(plan) && plan !== PLAN.Custom

/** A user who pays nothing is on the Free plan. */
export const DEFAULT_PLAN: PlanId = PLAN.Free

/** The limits of each plan; a plan is added here and in the migration's column, never in a `switch` (the product's plans and limits). */
export const PLANS: Readonly<Record<PlanId, Limits>> = {
  [PLAN.Free]: {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: SENTENCE_LENGTH.default,
    guestsPerBot: GUESTS_PER_BOT.default
  },
  // The numbers the plans start with (the product's plans and limits, task 17.2); an admin sets others on the page Plans or Defaults
  [PLAN.Plus]: {
    bots: 2,
    topicsPerBot: 10,
    runsPer24Hours: 5,
    fixedItemsPerBot: 3,
    retentionDays: 30,
    dataRequestTestsPerDay: 20,
    sentenceLength: SENTENCE_LENGTH.default,
    guestsPerBot: 3
  },
  [PLAN.Pro]: {
    bots: 5,
    topicsPerBot: 12,
    runsPer24Hours: 5,
    fixedItemsPerBot: 5,
    retentionDays: 60,
    dataRequestTestsPerDay: 20,
    sentenceLength: SENTENCE_LENGTH.default,
    guestsPerBot: 10
  },
  // The custom plan gives what the Free plan gives: what a customer has beyond it is the limits an admin raised for that customer (task 17.10)
  [PLAN.Custom]: {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: SENTENCE_LENGTH.default,
    guestsPerBot: GUESTS_PER_BOT.default
  }
}

/** A plan by the id a record keeps; the default plan for an id no plan has. */
export const planOf = (id: string): PlanId => Object.values(PLAN).find((known) => known === id) ?? DEFAULT_PLAN

/**
 * The limits of a user: those of their plan (`base`, the code's unless an admin set others, task 13.14), each raised to the user's override
 * where there is one (an override never lowers a limit), or unlimited where the override says so.
 */
export function effectiveLimits(plan: PlanId, override: LimitOverride, base: Limits = PLANS[plan]): Limits {
  const raised = (name: Exclude<LimitName, BoundedLimitName>): Limit => larger(base[name], override[name] ?? 0)
  return {
    bots: raised(LIMIT.Bots),
    topicsPerBot: raised(LIMIT.TopicsPerBot),
    runsPer24Hours: raised(LIMIT.RunsPer24Hours),
    fixedItemsPerBot: raised(LIMIT.FixedItemsPerBot),
    retentionDays: raised(LIMIT.RetentionDays),
    dataRequestTestsPerDay: raised(LIMIT.DataRequestTestsPerDay),
    // Never above what the contract holds, whatever the store has: this limit has no unlimited
    sentenceLength: atMost(SENTENCE_LENGTH.max, larger(base.sentenceLength, override.sentenceLength ?? 0)),
    guestsPerBot: atMost(GUESTS_PER_BOT.max, larger(base.guestsPerBot, override.guestsPerBot ?? 0))
  }
}
