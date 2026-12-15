/** The limits of a plan, each by the name the errors and the pages use (the product's plans and limits). */
export const LIMIT = {
  Bots: 'bots',
  TopicsPerBot: 'topicsPerBot',
  RunsPer24Hours: 'runsPer24Hours',
  FixedItemsPerBot: 'fixedItemsPerBot',
  RetentionDays: 'retentionDays'
} as const

export type LimitName = (typeof LIMIT)[keyof typeof LIMIT]

/** The limits of a bot's own shape, which a change of a bot may pass; the runs and the number of bots are counted elsewhere. */
export type BotShapeLimit = Exclude<LimitName, typeof LIMIT.Bots | typeof LIMIT.RunsPer24Hours>

/** What a user may do: a number for each limit. */
export type Limits = Readonly<Record<LimitName, number>>

/** Limits raised for one user: the ones an admin set, and no others. */
export type LimitOverride = Readonly<Partial<Record<LimitName, number>>>

/** The plans of the service, by the id a user's record keeps. */
export const PLAN = { Free: 'free' } as const

export type PlanId = (typeof PLAN)[keyof typeof PLAN]

/** A user who pays nothing is on the Free plan. */
export const DEFAULT_PLAN: PlanId = PLAN.Free

/** The limits of each plan; a plan is added here and in the migration's column, never in a `switch` (the product's plans and limits). */
export const PLANS: Readonly<Record<PlanId, Limits>> = {
  [PLAN.Free]: { bots: 1, topicsPerBot: 2, runsPer24Hours: 2, fixedItemsPerBot: 0, retentionDays: 14 }
}

/** A plan by the id a record keeps; the default plan for an id no plan has. */
export const planOf = (id: string): PlanId => Object.values(PLAN).find((known) => known === id) ?? DEFAULT_PLAN

/** The limits of a user: those of their plan, each raised to the user's override where there is one (an override never lowers a limit). */
export function effectiveLimits(plan: PlanId, override: LimitOverride): Limits {
  const base = PLANS[plan]
  const raised = (name: LimitName): number => Math.max(base[name], override[name] ?? 0)
  return {
    bots: raised(LIMIT.Bots),
    topicsPerBot: raised(LIMIT.TopicsPerBot),
    runsPer24Hours: raised(LIMIT.RunsPer24Hours),
    fixedItemsPerBot: raised(LIMIT.FixedItemsPerBot),
    retentionDays: raised(LIMIT.RetentionDays)
  }
}
