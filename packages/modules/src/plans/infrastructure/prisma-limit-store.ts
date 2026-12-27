import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { LimitStore, PlanRecord } from '../application/limit-store.js'
import { type Limit, UNLIMITED } from '../domain/limit.js'
import { isLimitValue, LIMIT, type LimitName, type LimitOverride } from '../domain/plan.js'

/** The limits whose number a column holds, each by the name of its column's field. */
const NUMBER_COLUMNS = Object.values(LIMIT)

/** What an override's row holds: a number in each column, null where the plan's limit stands, and the names of the unlimited ones. */
type OverrideColumns = Record<LimitName, number | null> & { readonly unlimited: string[] }

// A value that is no possible limit of its name (an unlimited sentence, say) is read as if it was left out
const overrideOf = (row: OverrideColumns | null): LimitOverride =>
  Object.fromEntries(
    NUMBER_COLUMNS.flatMap((name): [LimitName, Limit][] => {
      const value = row?.unlimited.includes(name) ? UNLIMITED : row?.[name]
      return value == null || !isLimitValue(name, value) ? [] : [[name, value]]
    })
  )

const columnsOf = (override: LimitOverride): OverrideColumns => ({
  ...(Object.fromEntries(
    NUMBER_COLUMNS.map((name) => [name, typeof override[name] === 'number' ? override[name] : null])
  ) as Record<LimitName, number | null>),
  unlimited: NUMBER_COLUMNS.filter((name) => override[name] === UNLIMITED)
})

export class PrismaLimitStore implements LimitStore {
  constructor(private readonly database: Database) {}

  async recordOf(userId: string): Promise<PlanRecord | null> {
    const user = await this.database.user.findUnique({
      where: { id: userId },
      select: { plan: true, limitOverride: true }
    })
    return user && { plan: user.plan, override: overrideOf(user.limitOverride) }
  }

  countBots(userId: string): Promise<number> {
    return this.database.bot.count({ where: { userId, deletedAt: null } })
  }

  // The same count as the start of a run makes under its lock (the runs module): the runs that were skipped never started, and a test run
  // is not one of the plan's runs (record 0013)
  countRuns(userId: string, since: Date): Promise<number> {
    return this.database.run.count({
      where: { userId, trigger: { not: RUN_TRIGGER.Test }, state: { not: RUN_STATE.Skipped }, createdAt: { gt: since } }
    })
  }

  async saveOverride(userId: string, override: LimitOverride, at: Date): Promise<boolean> {
    if ((await this.database.user.count({ where: { id: userId } })) === 0) return false
    const data = { ...columnsOf(override), updatedAt: at }
    await this.database.userLimitOverride.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data
    })
    return true
  }
}
