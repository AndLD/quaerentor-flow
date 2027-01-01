import type { PaymentMode, PaymentResult, PaymentReason, PlanPeriod, SubscriptionState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { type DiscountedSubscription, discountsOf } from './prisma-subscription-discounts.js'
import type {
  AdminBillingStore,
  EventRecord,
  HeldRecord,
  PaymentQuery,
  PaymentRecord,
  SubscriptionQuery,
  SubscriptionRecord,
  UserFilter
} from '../application/admin-billing.js'

/** The columns the page reads of a subscription, with what names its holder, its price and the plan it waits for. */
const SUBSCRIPTION_READ = {
  user: { select: { id: true, email: true } },
  price: { select: { amountCents: true, currency: true } },
  nextPrice: { select: { planId: true, period: true, amountCents: true, currency: true } }
} as const

type SubscriptionWithNames = Prisma.SubscriptionGetPayload<{ include: typeof SUBSCRIPTION_READ }>

// The columns of mode, period and state are held to their values by checks of the table
const recordOf = (row: SubscriptionWithNames): SubscriptionRecord => ({
  id: row.id,
  user: row.user,
  gateway: row.gateway,
  gatewaySubscriptionId: row.gatewaySubscriptionId,
  gatewayCustomerId: row.gatewayCustomerId,
  mode: row.mode as PaymentMode,
  planId: row.planId,
  period: row.period as PlanPeriod,
  state: row.state as SubscriptionState,
  price: row.price,
  // The discount it runs under is read by the store, for a page of rows at once
  discount: null,
  periodEnd: row.periodEnd,
  next: row.nextPrice && {
    planId: row.nextPrice.planId,
    period: row.nextPrice.period as PlanPeriod,
    price: { amountCents: row.nextPrice.amountCents, currency: row.nextPrice.currency }
  },
  startedAt: row.startedAt,
  endedAt: row.endedAt,
  endReason: row.endReason
})

/** What the discount of a subscription needs of its row. */
const discountedOf = (row: SubscriptionWithNames): DiscountedSubscription => ({
  id: row.id,
  gateway: row.gateway,
  gatewaySubscriptionId: row.gatewaySubscriptionId,
  mode: row.mode as PaymentMode,
  period: row.period as PlanPeriod,
  priceCents: row.price.amountCents
})

/** The rows of a user: by their id, or by a part of their email without regard to the case. */
const userWhere = (user: UserFilter): Prisma.SubscriptionWhereInput['user'] =>
  'id' in user ? { id: user.id } : { email: { contains: lettersOf(user.email), mode: 'insensitive' } }

/** The subscription that an event's JSON names, by the gateway's id of it. */
const subscriptionIdOf = (event: Prisma.JsonValue): string => {
  const told = (event as { subscription?: { subscriptionId?: unknown } | null } | null)?.subscription
  return typeof told?.subscriptionId === 'string' ? told.subscriptionId : ''
}

/**
 * A part of an email as a pattern of `ILIKE` that means just those letters: the database's `contains` takes `%` and `_` for wildcards, so that a
 * search for `%%%` would list everyone, and the search asks for at least three letters so that it never does.
 */
const lettersOf = (part: string): string => part.replace(/[\\%_]/g, (letter) => `\\${letter}`)

/** The billing as the admins' page reads it, from the tables of the subscriptions, the users and the events. */
export class PrismaAdminBillingStore implements AdminBillingStore {
  constructor(private readonly database: Database) {}

  async search(query: SubscriptionQuery, most: number): Promise<readonly SubscriptionRecord[]> {
    const { mode, state, plan, period, user, after } = query
    const rows = await this.database.subscription.findMany({
      where: {
        mode,
        ...(state !== undefined && { state }),
        ...(plan !== undefined && { planId: plan }),
        ...(period !== undefined && { period }),
        ...(user !== undefined && { user: userWhere(user) }),
        ...(after !== undefined && {
          OR: [{ startedAt: { lt: after.startedAt } }, { startedAt: after.startedAt, id: { lt: after.id } }]
        })
      },
      include: SUBSCRIPTION_READ,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: most
    })
    return this.recordsOf(rows)
  }

  /** The rows as records, each with the discount it runs under. */
  private async recordsOf(rows: readonly SubscriptionWithNames[]): Promise<readonly SubscriptionRecord[]> {
    const discounts = await discountsOf(this.database, rows.map(discountedOf))
    return rows.map((row) => ({ ...recordOf(row), discount: discounts.get(row.id) ?? null }))
  }

  async searchPayments(query: PaymentQuery, most: number): Promise<readonly PaymentRecord[]> {
    const { mode, result, from, until, user, after } = query
    const rows = await this.database.billingPayment.findMany({
      where: {
        mode,
        ...(result !== undefined && { result }),
        ...((from !== undefined || until !== undefined) && {
          occurredAt: { ...(from !== undefined && { gte: from }), ...(until !== undefined && { lt: until }) }
        }),
        ...(user !== undefined && { user: userWhere(user) }),
        ...(after !== undefined && {
          OR: [{ occurredAt: { lt: after.at } }, { occurredAt: after.at, id: { lt: after.id } }]
        })
      },
      include: { user: { select: { id: true, email: true } } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: most
    })
    // The columns of mode, result, reason and period are held to their values by checks of the table
    return rows.map((row) => ({
      id: row.id,
      user: row.user,
      gatewaySubscriptionId: row.gatewaySubscriptionId,
      planId: row.planId,
      period: row.period as PlanPeriod | null,
      reason: row.reason as PaymentReason | null,
      result: row.result as PaymentResult,
      amountCents: row.amountCents,
      currency: row.currency,
      mode: row.mode as PaymentMode,
      occurredAt: row.occurredAt
    }))
  }

  async held(mode: PaymentMode): Promise<readonly HeldRecord[]> {
    const rows = await this.database.subscription.findMany({
      where: { mode, state: { not: 'ended' } },
      select: {
        id: true,
        gateway: true,
        gatewaySubscriptionId: true,
        userId: true,
        state: true,
        period: true,
        price: { select: { amountCents: true, currency: true } }
      }
    })
    const discounts = await discountsOf(
      this.database,
      rows.map((row) => ({ ...row, mode, period: row.period as PlanPeriod, priceCents: row.price.amountCents }))
    )
    return rows.map((row) => ({
      userId: row.userId,
      state: row.state as SubscriptionState,
      period: row.period as PlanPeriod,
      price: row.price,
      discount: discounts.get(row.id) ?? null
    }))
  }

  user(userId: string): Promise<{ id: string; email: string | null; plan: string } | null> {
    return this.database.user.findUnique({ where: { id: userId }, select: { id: true, email: true, plan: true } })
  }

  async subscriptionsOf(userId: string): Promise<readonly SubscriptionRecord[]> {
    const rows = await this.database.subscription.findMany({
      where: { userId },
      include: SUBSCRIPTION_READ,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }]
    })
    return this.recordsOf(rows)
  }

  async eventsOf(
    subscriptions: readonly { gateway: string; gatewaySubscriptionId: string }[],
    most: number
  ): Promise<readonly EventRecord[]> {
    if (subscriptions.length === 0) return []
    const rows = await this.database.billingEvent.findMany({
      // The raw body is not read: it holds what the gateway sent, of which the admins need only the words of the service
      select: {
        id: true,
        gateway: true,
        kind: true,
        gatewayKind: true,
        mode: true,
        occurredAt: true,
        handledAt: true,
        outcome: true,
        event: true
      },
      where: {
        OR: subscriptions.map(({ gateway, gatewaySubscriptionId }) => ({
          gateway,
          event: { path: ['subscription', 'subscriptionId'], equals: gatewaySubscriptionId }
        }))
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: most
    })
    return rows.map(({ event, mode, ...row }) => ({
      ...row,
      mode: mode as PaymentMode,
      gatewaySubscriptionId: subscriptionIdOf(event)
    }))
  }
}
