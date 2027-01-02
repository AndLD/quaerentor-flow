import { PAYMENT_MODE } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { PlanGrantStore, PlanGrantUnit, StoredGrant, GrantEnd } from '../application/plan-grants.js'
import type { StoredSubscription } from '../application/subscription-rules.js'
import { subscriptionOf } from './prisma-billing-store.js'
import { followPlan } from './plan-sources.js'

type Transaction = Prisma.TransactionClient

interface GrantRow {
  readonly id: string
  readonly userId: string
  readonly planId: string
  readonly startsAt: Date
  readonly endsAt: Date | null
  readonly givenBy: string | null
  readonly endedAt: Date | null
  readonly endReason: string | null
}

// The end's reason is held to its three values by a check of the table
const grantOf = (row: GrantRow): StoredGrant => ({ ...row, endReason: row.endReason as GrantEnd | null })

/** The longest a transaction of the gifts may take. */
const TRANSACTION_MS = 20_000

class PrismaPlanGrantUnit implements PlanGrantUnit {
  constructor(private readonly transaction: Transaction) {}

  async lockUser(userId: string): Promise<boolean> {
    const rows = await this.transaction.$queryRaw<
      { id: string }[]
    >`select id from users where id = ${userId}::uuid for update`
    return rows.length > 0
  }

  async inForce(userId: string): Promise<StoredGrant | null> {
    const row = await this.transaction.planGrant.findFirst({ where: { userId, endedAt: null } })
    return row && grantOf(row)
  }

  async subscriptionsOf(userId: string): Promise<readonly StoredSubscription[]> {
    const rows = await this.transaction.subscription.findMany({
      where: { userId, state: { not: 'ended' }, mode: PAYMENT_MODE.Live }
    })
    return rows.map(subscriptionOf)
  }

  async save(grant: StoredGrant): Promise<void> {
    const { id, ...data } = grant
    await this.transaction.planGrant.upsert({ where: { id }, create: grant, update: data })
  }

  followPlan(userId: string, at: Date): Promise<string> {
    return followPlan(this.transaction, userId, at)
  }
}

/** The store of the gifts in PostgreSQL: the table `plan_grants`. */
export class PrismaPlanGrantStore implements PlanGrantStore {
  constructor(private readonly database: Database) {}

  transaction<T>(work: (unit: PlanGrantUnit) => Promise<T>): Promise<T> {
    return this.database.$transaction((transaction) => work(new PrismaPlanGrantUnit(transaction)), {
      timeout: TRANSACTION_MS
    })
  }

  async historyOf(userId: string, most: number): Promise<readonly StoredGrant[]> {
    const rows = await this.database.planGrant.findMany({
      where: { userId },
      orderBy: [{ startsAt: 'desc' }, { endedAt: { sort: 'asc', nulls: 'first' } }],
      take: most
    })
    return rows.map(grantOf)
  }

  async overdue(at: Date, most: number): Promise<readonly StoredGrant[]> {
    const rows = await this.database.planGrant.findMany({
      where: { endedAt: null, endsAt: { lte: at } },
      orderBy: { endsAt: 'asc' },
      take: most
    })
    return rows.map(grantOf)
  }

  async planOf(userId: string): Promise<string | null> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { plan: true } })
    return user?.plan ?? null
  }
}
