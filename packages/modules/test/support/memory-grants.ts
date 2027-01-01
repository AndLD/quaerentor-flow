import type { PlanGrantStore, PlanGrantUnit, StoredGrant } from '../../src/billing/application/plan-grants.js'
import type { MemoryBilling } from './memory-billing.js'

/**
 * The store of the gifts in memory, over the subscriptions and the plans of a `MemoryBilling`, as PostgreSQL keeps them: a transaction that writes
 * nothing when its work throws, and one gift in force for a user.
 */
export class MemoryGrants implements PlanGrantStore {
  /** The users that are not there: a gift to one is refused. */
  readonly missing = new Set<string>()

  constructor(private readonly billing: MemoryBilling) {}

  async transaction<T>(work: (unit: PlanGrantUnit) => Promise<T>): Promise<T> {
    const grants = new Map(this.billing.grants)
    const plans = new Map(this.billing.plans)
    const unit: PlanGrantUnit = {
      lockUser: (userId) => Promise.resolve(!this.missing.has(userId)),
      inForce: (userId) =>
        Promise.resolve(
          [...grants.values()].find((grant) => grant.userId === userId && grant.endedAt === null) ?? null
        ),
      subscriptionsOf: (userId) => this.billing.heldBy(userId),
      save: (grant) => {
        if (
          grant.endedAt === null &&
          [...grants.values()].some(
            (each) => each.id !== grant.id && each.userId === grant.userId && each.endedAt === null
          )
        ) {
          return Promise.reject(new Error('A second gift is in force for one user'))
        }
        grants.set(grant.id, grant)
        return Promise.resolve()
      },
      followPlan: (userId, at) => {
        // The gifts of this transaction, not yet written, count: the plan is read over them
        const plan = this.billing.planHeld(userId, at, undefined, grants)
        plans.set(userId, plan)
        return Promise.resolve(plan)
      }
    }
    const result = await work(unit)
    this.billing.grants.clear()
    grants.forEach((grant, id) => this.billing.grants.set(id, grant))
    this.billing.plans.clear()
    plans.forEach((plan, id) => this.billing.plans.set(id, plan))
    return result
  }

  historyOf(userId: string, most: number): Promise<readonly StoredGrant[]> {
    return Promise.resolve(
      [...this.billing.grants.values()]
        .filter((grant) => grant.userId === userId)
        .sort(
          (a, b) =>
            b.startsAt.getTime() - a.startsAt.getTime() || Number(b.endedAt === null) - Number(a.endedAt === null)
        )
        .slice(0, most)
    )
  }

  overdue(at: Date, most: number): Promise<readonly StoredGrant[]> {
    return Promise.resolve(
      [...this.billing.grants.values()]
        .filter((grant) => grant.endedAt === null && grant.endsAt !== null && grant.endsAt <= at)
        .sort((a, b) => (a.endsAt as Date).getTime() - (b.endsAt as Date).getTime())
        .slice(0, most)
    )
  }

  planOf(userId: string): Promise<string | null> {
    return Promise.resolve(this.missing.has(userId) ? null : (this.billing.plans.get(userId) ?? 'free'))
  }
}
