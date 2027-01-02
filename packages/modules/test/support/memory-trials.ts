import { failed, type Result, succeeded } from '@quaerentor/kernel'
import {
  TRIAL_REFUSAL,
  type StoredTrial,
  type StoredTrialSetting,
  type TrialBeginRefusal,
  type TrialStore
} from '../../src/billing/application/trials.js'

/**
 * The store of the trials in memory, as PostgreSQL keeps them: one real trial for an account, one that runs at a time, an end taken once, and the plan of
 * a user that follows what they hold (a running trial holds Pro; `plans` holds what the account already has by other means).
 */
export class MemoryTrials implements TrialStore {
  readonly trials = new Map<string, StoredTrial>()
  /** What a user's plan is, as the column keeps it; a user not in it is on the Free plan. */
  readonly plans = new Map<string, string>()
  /** The plan a user holds from elsewhere (a subscription, a gift); the column is the bigger of it and a running trial. */
  readonly otherwise = new Map<string, string>()
  private setting_: StoredTrialSetting = { days: null, changedAt: null, changedBy: null }

  of(userId: string): Promise<readonly StoredTrial[]> {
    return Promise.resolve(
      [...this.trials.values()]
        .filter((trial) => trial.userId === userId)
        .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    )
  }

  covered(userId: string): Promise<boolean> {
    return Promise.resolve(['pro', 'custom'].includes(this.plans.get(userId) ?? 'free'))
  }

  begin(trial: StoredTrial): Promise<Result<StoredTrial, TrialBeginRefusal>> {
    const own = [...this.trials.values()].filter(({ userId }) => userId === trial.userId)
    if (own.some(({ endedAt, endsAt }) => endedAt === null && endsAt > trial.startedAt)) {
      return Promise.resolve(failed(TRIAL_REFUSAL.Running))
    }
    if (trial.kind === 'real') {
      if (own.some(({ kind }) => kind === 'real')) return Promise.resolve(failed(TRIAL_REFUSAL.Used))
      if (['pro', 'custom'].includes(this.plans.get(trial.userId) ?? 'free')) {
        return Promise.resolve(failed(TRIAL_REFUSAL.Covered))
      }
    }
    this.trials.set(trial.id, trial)
    this.follow(trial.userId, trial.startedAt)
    return Promise.resolve(succeeded(trial))
  }

  overdue(at: Date, most: number): Promise<readonly StoredTrial[]> {
    return Promise.resolve(
      [...this.trials.values()]
        .filter(({ endedAt, endsAt }) => endedAt === null && endsAt <= at)
        .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
        .slice(0, most)
    )
  }

  end(trialId: string, at: Date): Promise<StoredTrial | null> {
    const trial = this.trials.get(trialId)
    if (trial === undefined || trial.endedAt !== null || trial.endsAt > at) return Promise.resolve(null)
    const ended = { ...trial, endedAt: at }
    this.trials.set(trialId, ended)
    this.follow(trial.userId, at)
    return Promise.resolve(ended)
  }

  endTests(userId: string, at: Date): Promise<number> {
    const running = [...this.trials.values()].filter(
      (trial) => trial.userId === userId && trial.kind === 'test' && trial.endedAt === null && trial.endsAt > at
    )
    for (const trial of running) this.trials.set(trial.id, { ...trial, endedAt: at })
    if (running.length > 0) this.follow(userId, at)
    return Promise.resolve(running.length)
  }

  running(at: Date, most: number): Promise<readonly StoredTrial[]> {
    return Promise.resolve(
      [...this.trials.values()]
        .filter(({ kind, endedAt, endsAt }) => kind === 'real' && endedAt === null && endsAt > at)
        .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
        .slice(0, most)
    )
  }

  noticed(trialId: string, notice: 'ending' | 'lastDay', at: Date): Promise<void> {
    const trial = this.trials.get(trialId)
    if (trial !== undefined) {
      this.trials.set(
        trialId,
        notice === 'ending' ? { ...trial, noticedEndingAt: at } : { ...trial, noticedLastDayAt: at }
      )
    }
    return Promise.resolve()
  }

  setting(): Promise<StoredTrialSetting> {
    return Promise.resolve(this.setting_)
  }

  saveDays(days: number, adminId: string, at: Date): Promise<void> {
    this.setting_ = { days, changedAt: at, changedBy: { id: adminId, email: null } }
    return Promise.resolve()
  }

  /** Sets the column to what the user holds at a time: the trial's plan while it runs, else what they hold otherwise, else Free. */
  private follow(userId: string, at: Date): void {
    const running = [...this.trials.values()].some(
      (trial) => trial.userId === userId && trial.endedAt === null && trial.endsAt > at
    )
    const other = this.otherwise.get(userId)
    this.plans.set(userId, running && other !== 'custom' ? 'pro' : (other ?? 'free'))
  }
}
