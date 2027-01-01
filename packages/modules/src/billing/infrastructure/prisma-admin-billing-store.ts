import type { PaymentMode, PlanPeriod, SubscriptionState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type {
  AdminBillingStore,
  EventRecord,
  SubscriptionQuery,
  SubscriptionRecord
} from '../application/admin-billing.js'

/** The columns the page reads of a subscription, with what names its holder, its price and the plan it waits for. */
const SUBSCRIPTION_READ = {
  user: { select: { id: true, email: true } },
  price: { select: { amountCents: true, currency: true } },
  nextPrice: { select: { planId: true, period: true } }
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
  periodEnd: row.periodEnd,
  next: row.nextPrice && { planId: row.nextPrice.planId, period: row.nextPrice.period as PlanPeriod },
  startedAt: row.startedAt,
  endedAt: row.endedAt,
  endReason: row.endReason
})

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
    const { mode, state, email, after } = query
    const rows = await this.database.subscription.findMany({
      where: {
        mode,
        ...(state !== undefined && { state }),
        ...(email !== undefined && { user: { email: { contains: lettersOf(email), mode: 'insensitive' } } }),
        ...(after !== undefined && {
          OR: [{ startedAt: { lt: after.startedAt } }, { startedAt: after.startedAt, id: { lt: after.id } }]
        })
      },
      include: SUBSCRIPTION_READ,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: most
    })
    return rows.map(recordOf)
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
    return rows.map(recordOf)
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
