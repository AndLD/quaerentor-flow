import { exceeds } from './limit.js'
import { type BotShapeLimit, LIMIT, type Limits } from './plan.js'

/** The parts of a bot's configuration that a plan limits. */
export interface LimitedConfiguration {
  readonly topics: readonly { readonly fixedItems: readonly unknown[] }[]
  readonly retention: { readonly enabled: boolean; readonly days: number }
}

/** The measures of a configuration, each against its limit. */
const measures = (
  configuration: LimitedConfiguration
): readonly { readonly limit: BotShapeLimit; readonly size: number }[] => [
  { limit: LIMIT.TopicsPerBot, size: configuration.topics.length },
  {
    limit: LIMIT.FixedItemsPerBot,
    size: configuration.topics.reduce((sum, { fixedItems }) => sum + fixedItems.length, 0)
  },
  { limit: LIMIT.RetentionDays, size: configuration.retention.enabled ? configuration.retention.days : 0 }
]

/**
 * The first limit that a configuration breaches, or nothing. A saved bot that is over a limit already (the plan became smaller, the product's
 * "a smaller plan") is not locked out of its edits: it may keep what it has or go down, and is refused only for growing past the limit.
 */
export function breachedLimit(
  configuration: LimitedConfiguration,
  limits: Limits,
  saved: LimitedConfiguration | null
): BotShapeLimit | null {
  const before = saved === null ? [] : measures(saved)
  const breach = measures(configuration).find(
    ({ limit, size }) => exceeds(size, limits[limit]) && size > (before.find((old) => old.limit === limit)?.size ?? 0)
  )
  return breach?.limit ?? null
}

/**
 * Every limit of a bot's shape that a configuration passes, not only the first: a bot handed to a user whose plan is smaller is refused with all that
 * does not fit (task 22.6). The retention is no refusal there, its period is cut to the plan's at each read.
 */
export function breachedLimits(
  configuration: LimitedConfiguration,
  limits: Pick<Limits, 'topicsPerBot' | 'fixedItemsPerBot'>
): readonly (typeof LIMIT.TopicsPerBot | typeof LIMIT.FixedItemsPerBot)[] {
  const shape = [
    { limit: LIMIT.TopicsPerBot, size: configuration.topics.length },
    {
      limit: LIMIT.FixedItemsPerBot,
      size: configuration.topics.reduce((sum, { fixedItems }) => sum + fixedItems.length, 0)
    }
  ] as const
  return shape.filter(({ limit, size }) => exceeds(size, limits[limit])).map(({ limit }) => limit)
}
