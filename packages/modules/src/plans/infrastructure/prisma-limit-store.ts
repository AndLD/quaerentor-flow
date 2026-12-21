import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { LimitStore, PlanRecord } from '../application/limit-store.js'
import type { LimitOverride } from '../domain/plan.js'

/** The columns of an override, each null where the plan's limit stands. */
interface OverrideColumns {
  readonly bots: number | null
  readonly topicsPerBot: number | null
  readonly runsPer24Hours: number | null
  readonly fixedItemsPerBot: number | null
  readonly retentionDays: number | null
}

const overrideOf = (row: OverrideColumns | null): LimitOverride => ({
  ...(row?.bots != null && { bots: row.bots }),
  ...(row?.topicsPerBot != null && { topicsPerBot: row.topicsPerBot }),
  ...(row?.runsPer24Hours != null && { runsPer24Hours: row.runsPer24Hours }),
  ...(row?.fixedItemsPerBot != null && { fixedItemsPerBot: row.fixedItemsPerBot }),
  ...(row?.retentionDays != null && { retentionDays: row.retentionDays })
})

const columnsOf = (override: LimitOverride): OverrideColumns => ({
  bots: override.bots ?? null,
  topicsPerBot: override.topicsPerBot ?? null,
  runsPer24Hours: override.runsPer24Hours ?? null,
  fixedItemsPerBot: override.fixedItemsPerBot ?? null,
  retentionDays: override.retentionDays ?? null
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
