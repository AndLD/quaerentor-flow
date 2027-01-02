import { TRIAL_PLAN } from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { planSize } from '../application/plan-rule.js'
import {
  TRIAL_REFUSAL,
  type StoredTrial,
  type StoredTrialSetting,
  type TrialBeginRefusal,
  type TrialStore
} from '../application/trials.js'
import { followPlan } from './plan-sources.js'

/** The one row of the trial's setting. */
const SETTING_ID = 1

/** The longest a transaction of the trials may take. */
const TRANSACTION_MS = 20_000

interface TrialRow {
  readonly id: string
  readonly userId: string
  readonly kind: string
  readonly startedAt: Date
  readonly endsAt: Date
  readonly endedAt: Date | null
  readonly noticedEndingAt: Date | null
  readonly noticedLastDayAt: Date | null
}

// The kind is held to its two values by a check of the table
const trialOf = (row: TrialRow): StoredTrial => ({ ...row, kind: row.kind as StoredTrial['kind'] })

/** The store of the trials in PostgreSQL: the tables `trials` and `trial_settings`. */
export class PrismaTrialStore implements TrialStore {
  constructor(private readonly database: Database) {}

  async of(userId: string): Promise<readonly StoredTrial[]> {
    const rows = await this.database.trial.findMany({ where: { userId }, orderBy: { startedAt: 'desc' } })
    return rows.map(trialOf)
  }

  async covered(userId: string): Promise<boolean> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { plan: true } })
    return user !== null && planSize(user.plan) >= planSize(TRIAL_PLAN)
  }

  begin(trial: StoredTrial): Promise<Result<StoredTrial, TrialBeginRefusal>> {
    return this.database.$transaction(
      async (transaction) => {
        // The user's record is held first, so that two presses at once are taken one after the other
        const locked = await transaction.$queryRaw<
          { id: string; plan: string }[]
        >`select id, plan from users where id = ${trial.userId}::uuid for update`
        const user = locked[0]
        if (user === undefined) throw new Error('The user of a trial is not there')
        const own = await transaction.trial.findMany({ where: { userId: trial.userId } })
        if (own.some(({ endedAt, endsAt }) => endedAt === null && endsAt > trial.startedAt)) {
          return failed(TRIAL_REFUSAL.Running)
        }
        if (trial.kind === 'real') {
          if (own.some(({ kind }) => kind === 'real')) return failed(TRIAL_REFUSAL.Used)
          if (planSize(user.plan) >= planSize(TRIAL_PLAN)) return failed(TRIAL_REFUSAL.Covered)
        }
        await transaction.trial.create({ data: trial })
        await followPlan(transaction, trial.userId, trial.startedAt)
        return succeeded(trial)
      },
      { timeout: TRANSACTION_MS }
    )
  }

  async overdue(at: Date, most: number): Promise<readonly StoredTrial[]> {
    const rows = await this.database.trial.findMany({
      where: { endedAt: null, endsAt: { lte: at } },
      orderBy: { endsAt: 'asc' },
      take: most
    })
    return rows.map(trialOf)
  }

  end(trialId: string, at: Date): Promise<StoredTrial | null> {
    return this.database.$transaction(
      async (transaction) => {
        // The one who takes the end marks it, and only while it is not marked: a second pass at once takes nothing
        const taken = await transaction.trial.updateManyAndReturn({
          where: { id: trialId, endedAt: null, endsAt: { lte: at } },
          data: { endedAt: at }
        })
        const row = taken[0]
        if (row === undefined) return null
        await followPlan(transaction, row.userId, at)
        return trialOf(row)
      },
      { timeout: TRANSACTION_MS }
    )
  }

  endTests(userId: string, at: Date): Promise<number> {
    return this.database.$transaction(
      async (transaction) => {
        const { count } = await transaction.trial.updateMany({
          where: { userId, kind: 'test', endedAt: null, endsAt: { gt: at } },
          data: { endedAt: at }
        })
        if (count > 0) await followPlan(transaction, userId, at)
        return count
      },
      { timeout: TRANSACTION_MS }
    )
  }

  async running(at: Date, most: number): Promise<readonly StoredTrial[]> {
    const rows = await this.database.trial.findMany({
      where: { kind: 'real', endedAt: null, endsAt: { gt: at } },
      orderBy: { endsAt: 'asc' },
      take: most
    })
    return rows.map(trialOf)
  }

  async noticed(trialId: string, notice: 'ending' | 'lastDay', at: Date): Promise<void> {
    await this.database.trial.updateMany({
      where: { id: trialId },
      data: notice === 'ending' ? { noticedEndingAt: at } : { noticedLastDayAt: at }
    })
  }

  async setting(): Promise<StoredTrialSetting> {
    const row = await this.database.trialSetting.findUnique({
      where: { id: SETTING_ID },
      include: { admin: { select: { id: true, email: true } } }
    })
    return row === null
      ? { days: null, changedAt: null, changedBy: null }
      : { days: row.days, changedAt: row.changedAt, changedBy: row.admin }
  }

  async saveDays(days: number, adminId: string, at: Date): Promise<void> {
    const data = { days, changedAt: at, changedBy: adminId }
    await this.database.trialSetting.upsert({
      where: { id: SETTING_ID },
      create: { id: SETTING_ID, ...data },
      update: data
    })
  }
}
