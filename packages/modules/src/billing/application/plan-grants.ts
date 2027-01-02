import { failed, type Clock, type Result, succeeded } from '@quaerentor/kernel'
import { PLAN } from '../../plans/index.js'
import { planSize } from './plan-rule.js'
import type { StoredSubscription } from './subscription-rules.js'

/** The token of `PlanGrants` among the providers. */
export const PLAN_GRANTS = Symbol('PlanGrants')

/** Why a gift ended: its end came, an admin took it back, or another gift took its place. */
export const GRANT_END = { Expired: 'expired', TakenBack: 'taken-back', Replaced: 'replaced' } as const
export type GrantEnd = (typeof GRANT_END)[keyof typeof GRANT_END]

/** A plan an admin gave a user for nothing, as it is kept. */
export interface StoredGrant {
  readonly id: string
  readonly userId: string
  readonly planId: string
  readonly startsAt: Date
  /** Nothing: it lasts until an admin takes it back. */
  readonly endsAt: Date | null
  /** Nothing once the admin's account is erased. */
  readonly givenBy: string | null
  readonly endedAt: Date | null
  readonly endReason: GrantEnd | null
}

/** What one change of the gifts may read and write, in one transaction of the store. */
export interface PlanGrantUnit {
  /** Holds the user's record for the rest of the transaction, so that two changes of one user's plan run one after the other; false for no such user. */
  lockUser(userId: string): Promise<boolean>
  /** The gift in force for a user, whatever its end: one that ran out and was not ended yet by the job is found. */
  inForce(userId: string): Promise<StoredGrant | null>
  /** The subscriptions of a user that hold a plan and are paid with real money: a test one pays nothing (17.15). */
  subscriptionsOf(userId: string): Promise<readonly StoredSubscription[]>
  /** Makes or replaces a gift, by its id. */
  save(grant: StoredGrant): Promise<void>
  /** Sets the plan of the user to what they hold, by the one rule; the plan that came out. */
  followPlan(userId: string, at: Date): Promise<string>
}

/** The store of the gifts. */
export interface PlanGrantStore {
  /** Runs a piece of work in one transaction. */
  transaction<T>(work: (unit: PlanGrantUnit) => Promise<T>): Promise<T>
  /** The gifts made to a user, the newest first, at most a number of them. */
  historyOf(userId: string, most: number): Promise<readonly StoredGrant[]>
  /** The gifts in force whose end came at a time, oldest first, at most a number of them. */
  overdue(at: Date, most: number): Promise<readonly StoredGrant[]>
  /** The plan the user is on now. */
  planOf(userId: string): Promise<string | null>
}

/** What tells whether a plan is one of the catalog. */
export interface KnownPlans {
  has(planId: string): Promise<boolean>
}

/** Why a gift was refused. */
export const GRANT_FAILURE = {
  NoSuchPlan: 'no-such-plan',
  NoSuchUser: 'no-such-user',
  /** The Free plan is what everyone has: giving it gives nothing. */
  FreePlan: 'free-plan',
  /** The end is not after now. */
  EndPast: 'end-past',
  /** The user pays for a plan as big as the gift, or the gift is the custom plan, which gives less than what they pay for. */
  AlreadyPaying: 'already-paying',
  /** No gift is in force to take back. */
  NoGrant: 'no-grant'
} as const
export type GrantFailure = (typeof GRANT_FAILURE)[keyof typeof GRANT_FAILURE]

/** What an admin chooses for a gift: the plan and when it ends, or never. */
export interface GrantToGive {
  readonly planId: string
  readonly endsAt: Date | null
}

/** A user's plan now, the gift in force and the gifts before it. */
export interface GrantsOfUser {
  readonly plan: string
  readonly inForce: StoredGrant | null
  readonly history: readonly StoredGrant[]
}

/** The most gifts of one user that are listed. */
const MOST_HISTORY = 20

/** The most gifts one run of the job ends; the rest wait for the next run. */
const MOST_PER_RUN = 100

/**
 * The free subscription (task 17.6): an admin gives a user a plan for nothing, with an end or without, and takes it back. It is no subscription at
 * the gateway and counts as no payment. The user's plan follows it by the one rule (`planToHold`), so a gift is never undone by an event of a
 * subscription, and an end that came is applied by the job of the billing even when nobody looks. A user has one gift in force: a new one takes the
 * place of the old.
 */
export class PlanGrants {
  constructor(
    private readonly store: PlanGrantStore,
    private readonly plans: KnownPlans,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  /** The gift in force and the gifts before it, for an admin's page; the plan is the user's own now. */
  async of(userId: string): Promise<Result<GrantsOfUser, typeof GRANT_FAILURE.NoSuchUser>> {
    const plan = await this.store.planOf(userId)
    if (plan === null) return failed(GRANT_FAILURE.NoSuchUser)
    const history = await this.store.historyOf(userId, MOST_HISTORY)
    const now = this.clock.now()
    return succeeded({ plan, inForce: history.find((grant) => inForceAt(grant, now)) ?? null, history })
  }

  /**
   * Gives a user a plan for nothing. Refused for a plan the catalog lacks, the Free plan, an end that is not in the future, and for a user who pays for a plan
   * as big already (nothing would be gained) or who would be given the custom plan (which gives less than what they pay for): they are told to end
   * what they pay first. A user who pays for a smaller plan may be given a bigger one, and pays on for the smaller until they cancel.
   */
  async give(userId: string, gift: GrantToGive, adminId: string): Promise<Result<GrantsOfUser, GrantFailure>> {
    if (!(await this.plans.has(gift.planId))) return failed(GRANT_FAILURE.NoSuchPlan)
    if (gift.planId === PLAN.Free) return failed(GRANT_FAILURE.FreePlan)
    const now = this.clock.now()
    if (gift.endsAt !== null && gift.endsAt.getTime() <= now.getTime()) return failed(GRANT_FAILURE.EndPast)
    const refused = await this.store.transaction(async (unit): Promise<GrantFailure | null> => {
      if (!(await unit.lockUser(userId))) return GRANT_FAILURE.NoSuchUser
      const paid = Math.max(-1, ...(await unit.subscriptionsOf(userId)).map(({ planId }) => planSize(planId)))
      if (paid >= 0 && (gift.planId === PLAN.Custom || planSize(gift.planId) <= paid))
        return GRANT_FAILURE.AlreadyPaying
      const current = await unit.inForce(userId)
      if (current !== null) await unit.save(ended(current, now, GRANT_END.Replaced))
      await unit.save({
        id: this.newId(),
        userId,
        planId: gift.planId,
        startsAt: now,
        endsAt: gift.endsAt,
        givenBy: adminId,
        endedAt: null,
        endReason: null
      })
      await unit.followPlan(userId, now)
      return null
    })
    return refused === null ? this.of(userId) : failed(refused)
  }

  /** Takes back a gift that is in force, and the user's plan follows what else they hold; one that ended, or is another user's, is not found. */
  async takeBack(userId: string, grantId: string): Promise<Result<GrantsOfUser, GrantFailure>> {
    const now = this.clock.now()
    const refused = await this.store.transaction(async (unit): Promise<GrantFailure | null> => {
      if (!(await unit.lockUser(userId))) return GRANT_FAILURE.NoSuchUser
      const current = await unit.inForce(userId)
      if (current?.id !== grantId) return GRANT_FAILURE.NoGrant
      await unit.save(ended(current, now, GRANT_END.TakenBack))
      await unit.followPlan(userId, now)
      return null
    })
    return refused === null ? this.of(userId) : failed(refused)
  }

  /**
   * Ends the gifts whose end came, and the users' plans follow, which the job of the billing does every few minutes so that no gift outlasts its end
   * because nobody looked. Each gift is read again in its own transaction: one taken back or replaced meanwhile is left as it is. Answers how many ended.
   */
  async endOverdue(): Promise<number> {
    const now = this.clock.now()
    let count = 0
    for (const due of await this.store.overdue(now, MOST_PER_RUN)) {
      const done = await this.store.transaction(async (unit) => {
        if (!(await unit.lockUser(due.userId))) return false
        const current = await unit.inForce(due.userId)
        if (current?.id !== due.id || !endCame(current, now)) return false
        await unit.save(ended(current, now, GRANT_END.Expired))
        await unit.followPlan(due.userId, now)
        return true
      })
      if (done) count += 1
    }
    return count
  }
}

const endCame = (grant: StoredGrant, at: Date): boolean =>
  grant.endsAt !== null && grant.endsAt.getTime() <= at.getTime()

/** Whether a gift is in force at a time: not ended, and its end, if any, not come. */
export const inForceAt = (grant: StoredGrant, at: Date): boolean => grant.endedAt === null && !endCame(grant, at)

const ended = (grant: StoredGrant, at: Date, reason: GrantEnd): StoredGrant => ({
  ...grant,
  endedAt: at,
  endReason: reason
})
