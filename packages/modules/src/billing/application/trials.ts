import { type AdminTrial, type MyTrial, TRIAL_DAYS, TRIAL_STATE, type TrialState } from '@quaerentor/contracts'
import { type Clock, failed, NOTIFICATION_KIND, type Notifier, type Result, succeeded } from '@quaerentor/kernel'
import type { BuyingSwitch } from './buying-switch.js'

/** The token of `Trials` among the providers. */
export const TRIALS = Symbol('Trials')

const DAY_MS = 24 * 60 * 60 * 1000

/** How many trials one pass of the job takes, so that a long wait never makes one pass last for minutes. */
const PASS_SIZE = 200

/** A trial as the service keeps it (billing, Payments). */
export interface StoredTrial {
  readonly id: string
  readonly userId: string
  /** `real` is the account's own, one only; `test` is an admin's try on the page of test payments (17.15) and uses up nothing. */
  readonly kind: 'real' | 'test'
  readonly startedAt: Date
  readonly endsAt: Date
  /** When the job took the end; nothing while it runs, and for a while after its time has come, until the job looks. */
  readonly endedAt: Date | null
  readonly noticedEndingAt: Date | null
  readonly noticedLastDayAt: Date | null
}

/** The length of the trial as it is kept: nothing before an admin sets it, and it is a week then. */
export interface StoredTrialSetting {
  readonly days: number | null
  readonly changedAt: Date | null
  readonly changedBy: { readonly id: string; readonly email: string | null } | null
}

/** Why a trial was not begun. */
export const TRIAL_REFUSAL = {
  BuyingClosed: 'buying-closed',
  Used: 'used',
  Running: 'running',
  Covered: 'covered'
} as const
export type TrialRefusal = (typeof TRIAL_REFUSAL)[keyof typeof TRIAL_REFUSAL]

/** What the store says when it cannot begin a trial: the refusals above but buying's, which the switch gives before the store is asked. */
export type TrialBeginRefusal = Exclude<TrialRefusal, typeof TRIAL_REFUSAL.BuyingClosed>

/** The store of the trials. Every write that changes what a user holds follows the user's plan in its own transaction (`followPlan` of the rule of the plan). */
export interface TrialStore {
  /** The trials of a user, newest first. */
  of(userId: string): Promise<readonly StoredTrial[]>
  /** Whether the account holds a plan of the size of the trial's or bigger now. */
  covered(userId: string): Promise<boolean>
  /**
   * Begins a trial in one transaction: refused for a running one, for an account that had its own (a `real` kind only), and for one that holds the
   * plan already (a `real` kind only); else writes it and follows the user's plan.
   */
  begin(trial: StoredTrial): Promise<Result<StoredTrial, TrialBeginRefusal>>
  /** The trials whose time has come and that the job has not taken, the oldest end first. */
  overdue(at: Date, most: number): Promise<readonly StoredTrial[]>
  /** Takes the end of a trial once: marks it, and follows the user's plan; nothing when another pass took it. */
  end(trialId: string, at: Date): Promise<StoredTrial | null>
  /** Ends at once every `test` trial of a user that runs, in one transaction that follows the user's plan (17.15); answers how many ended. */
  endTests(userId: string, at: Date): Promise<number>
  /** The real trials that run and have a notice to send, the oldest first. */
  running(at: Date, most: number): Promise<readonly StoredTrial[]>
  noticed(trialId: string, notice: 'ending' | 'lastDay', at: Date): Promise<void>
  setting(): Promise<StoredTrialSetting>
  saveDays(days: number, adminId: string, at: Date): Promise<void>
}

/** What is done when a trial has ended and the account is on the plan it holds without it: the choice of what stays active (17.9) is asked for here. */
export type AfterTrialEnd = (trial: StoredTrial, at: Date) => Promise<void>

/** The moment of each notice of a trial: the first comes three days before the end, and the second on the last day. */
export const noticeWindows = (trial: StoredTrial): { ending: [Date, Date]; lastDay: [Date, Date] } => ({
  ending: [new Date(trial.endsAt.getTime() - 3 * DAY_MS), new Date(trial.endsAt.getTime() - 2 * DAY_MS)],
  lastDay: [new Date(trial.endsAt.getTime() - DAY_MS), trial.endsAt]
})

/**
 * The trial (task 17.4): a week of Pro with no card, run by the service and once for each account, and begun only where buying is open for the person,
 * by the API too. One that has begun runs to its end when buying is closed again. The plan it gives is one more source of the one rule of a user's
 * plan (`followPlan`), so it never lowers what a subscription gives.
 */
export class Trials {
  constructor(
    private readonly store: TrialStore,
    private readonly buying: Pick<BuyingSwitch, 'isOpenFor'>,
    private readonly notifier: Notifier,
    private readonly afterEnd: AfterTrialEnd,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  /** The length the next trial has, in days. */
  async days(): Promise<number> {
    return (await this.store.setting()).days ?? TRIAL_DAYS.default
  }

  /** Where a person stands with the trial. */
  async mine(userId: string): Promise<MyTrial> {
    const days = await this.days()
    const now = this.clock.now()
    const own = await this.store.of(userId)
    const running = own.find(({ endsAt, endedAt }) => endedAt === null && endsAt > now)
    if (running !== undefined) return { state: TRIAL_STATE.Running, days, endsAt: running.endsAt.toISOString() }
    const state = await this.stateWithoutOne(
      userId,
      own.some(({ kind }) => kind === 'real')
    )
    return { state, days, endsAt: null }
  }

  private async stateWithoutOne(userId: string, used: boolean): Promise<TrialState> {
    if (used) return TRIAL_STATE.Used
    if (!(await this.buying.isOpenFor(userId))) return TRIAL_STATE.Closed
    return (await this.store.covered(userId)) ? TRIAL_STATE.Covered : TRIAL_STATE.Available
  }

  /** Begins the account's trial; refused while buying is not open for the person, and for an account that had its trial or holds the plan. */
  async start(userId: string): Promise<Result<MyTrial, TrialRefusal>> {
    if (!(await this.buying.isOpenFor(userId))) return failed(TRIAL_REFUSAL.BuyingClosed)
    return this.begin(userId, 'real')
  }

  /**
   * An admin's try of the trial on the page of test payments (17.15): it begins whatever the switch says, holds the plan while it runs, and uses up
   * the admin's own trial nothing. One that runs is not begun twice.
   */
  startTest(userId: string): Promise<Result<MyTrial, TrialRefusal>> {
    return this.begin(userId, 'test')
  }

  /** Ends the admin's running test trial at once, from the page of test payments: the account is back on the plan it holds without it (17.15). */
  async endTest(userId: string): Promise<void> {
    await this.store.endTests(userId, this.clock.now())
  }

  /** The end of the admin's test trial that runs, for the page of test payments; nothing when none runs. */
  async testEndsAt(userId: string): Promise<Date | null> {
    const now = this.clock.now()
    const running = (await this.store.of(userId)).find(
      ({ kind, endedAt, endsAt }) => kind === 'test' && endedAt === null && endsAt > now
    )
    return running?.endsAt ?? null
  }

  private async begin(userId: string, kind: StoredTrial['kind']): Promise<Result<MyTrial, TrialRefusal>> {
    const days = await this.days()
    const startedAt = this.clock.now()
    const result = await this.store.begin({
      id: this.newId(),
      userId,
      kind,
      startedAt,
      endsAt: new Date(startedAt.getTime() + days * DAY_MS),
      endedAt: null,
      noticedEndingAt: null,
      noticedLastDayAt: null
    })
    if (!result.ok) return failed(result.error)
    return succeeded({ state: TRIAL_STATE.Running, days, endsAt: result.value.endsAt.toISOString() })
  }

  /** The trial's setting, for the admin area. */
  async forAdmin(): Promise<AdminTrial> {
    const { changedAt, changedBy } = await this.store.setting()
    return { days: await this.days(), changedAt: changedAt?.toISOString() ?? null, changedBy }
  }

  /** Sets the length of the trials that begin from now on; one that runs keeps its end. */
  async setDays(days: number, adminId: string): Promise<AdminTrial> {
    await this.store.saveDays(days, adminId, this.clock.now())
    return this.forAdmin()
  }

  /** The job of the billing: the trials whose time has come end, and the notices that are due are told. */
  async settle(): Promise<void> {
    const now = this.clock.now()
    for (const due of await this.store.overdue(now, PASS_SIZE)) {
      const ended = await this.store.end(due.id, now)
      // A test trial's end asks for nothing: a test pauses nothing of the admin's (17.15)
      if (ended?.kind === 'real') await this.afterEnd(ended, now)
    }
    for (const trial of await this.store.running(now, PASS_SIZE)) await this.notify(trial, now)
  }

  /** Tells a user that the trial ends in three days, and again on its last day, each once and only inside its own day: a job that was down is not late with a lie. */
  private async notify(trial: StoredTrial, now: Date): Promise<void> {
    const { ending, lastDay } = noticeWindows(trial)
    const inside = ([from, until]: [Date, Date]): boolean => now >= from && now < until
    if (trial.noticedEndingAt === null && inside(ending)) {
      await this.notifier.tell(trial.userId, {
        kind: NOTIFICATION_KIND.TrialEnding,
        params: { endsAt: trial.endsAt.toISOString() },
        key: `trial-ending-${trial.id}`
      })
      await this.store.noticed(trial.id, 'ending', now)
    }
    if (trial.noticedLastDayAt === null && inside(lastDay)) {
      await this.notifier.tell(trial.userId, {
        kind: NOTIFICATION_KIND.TrialLastDay,
        params: { endsAt: trial.endsAt.toISOString() },
        key: `trial-last-day-${trial.id}`
      })
      await this.store.noticed(trial.id, 'lastDay', now)
    }
  }
}
