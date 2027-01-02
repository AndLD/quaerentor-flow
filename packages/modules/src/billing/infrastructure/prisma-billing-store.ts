import type { BuyingPosition, PaymentMode, PlanPeriod, SubscriptionState } from '@quaerentor/contracts'
import { BUYING } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type {
  BillingScope,
  BillingStore,
  BillingUnit,
  EventKey,
  EventOutcome,
  EventToKeep,
  StoredBuying,
  StoredCheckout,
  StoredEvent
} from '../application/billing-store.js'
import type { StoredPayment } from '../application/billing-payments.js'
import type { GatewayEvent, GatewaySubscription } from '../application/payment-gateway.js'
import type { EndReason, StoredSubscription } from '../application/subscription-rules.js'
import { followPlan } from './plan-sources.js'
import { discountsOf } from './prisma-subscription-discounts.js'

type Transaction = Prisma.TransactionClient

/** The states that hold a plan: every one but the ended one. */
const HOLDING = { not: 'ended' } as const

/** The longest a transaction of the billing may take. */
const TRANSACTION_MS = 20_000

/** The one row of the switch of buying. */
const SWITCH_ID = 1

interface SubscriptionRow {
  readonly id: string
  readonly userId: string | null
  readonly gateway: string
  readonly gatewaySubscriptionId: string
  readonly gatewayCustomerId: string | null
  readonly mode: string
  readonly priceId: string
  readonly planId: string
  readonly period: string
  readonly state: string
  readonly periodEnd: Date | null
  readonly nextPriceId: string | null
  readonly lastEventAt: Date
  readonly startedAt: Date
  readonly endedAt: Date | null
  readonly endReason: string | null
}

// The columns of mode, period and state are held to their values by checks of the table; the end's reason is written only from `END_REASON`
export const subscriptionOf = (row: SubscriptionRow): StoredSubscription => ({
  ...row,
  mode: row.mode as PaymentMode,
  period: row.period as PlanPeriod,
  state: row.state as SubscriptionState,
  endReason: row.endReason as EndReason | null
})

/** An event as the store keeps it in JSON: the dates as text. */
function eventOf(json: Prisma.JsonValue): GatewayEvent {
  const stored = json as unknown as Omit<GatewayEvent, 'occurredAt' | 'subscription'> & {
    occurredAt: string
    subscription: (Omit<GatewaySubscription, 'periodEnd'> & { periodEnd: string | null }) | null
  }
  return {
    ...stored,
    occurredAt: new Date(stored.occurredAt),
    subscription: stored.subscription && {
      ...stored.subscription,
      periodEnd: stored.subscription.periodEnd === null ? null : new Date(stored.subscription.periodEnd)
    }
  }
}

/** One handling of an event, in a transaction of PostgreSQL. */
class PrismaBillingUnit implements BillingUnit {
  constructor(
    private readonly transaction: Transaction,
    private readonly scope: BillingScope
  ) {}

  async lockSubscription(gateway: string, gatewaySubscriptionId: string): Promise<void> {
    await this.transaction
      .$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${gateway}:${gatewaySubscriptionId}`}))`
  }

  async current(subscription: StoredSubscription): Promise<StoredSubscription> {
    await this.lockSubscription(subscription.gateway, subscription.gatewaySubscriptionId)
    return subscriptionOf(await this.transaction.subscription.findUniqueOrThrow({ where: { id: subscription.id } }))
  }

  async claimEvent({ gateway, id }: EventKey, at: Date): Promise<GatewayEvent | null> {
    const [row] = await this.transaction.$queryRaw<{ event: Prisma.JsonValue }[]>`
      update billing_events set handled_at = ${at} where gateway = ${gateway} and id = ${id} and handled_at is null returning event`
    return row === undefined ? null : eventOf(row.event)
  }

  async noteOutcome({ gateway, id }: EventKey, outcome: EventOutcome): Promise<void> {
    await this.transaction.billingEvent.update({ where: { gateway_id: { gateway, id } }, data: { outcome } })
  }

  async checkout(id: string): Promise<StoredCheckout | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null
    const row = await this.transaction.billingCheckout.findUnique({ where: { id } })
    return row && { ...row, mode: row.mode as PaymentMode }
  }

  async subscription(gateway: string, gatewaySubscriptionId: string): Promise<StoredSubscription | null> {
    const row = await this.transaction.subscription.findUnique({
      where: { gateway_gatewaySubscriptionId: { gateway, gatewaySubscriptionId } }
    })
    return row && subscriptionOf(row)
  }

  async saveSubscription(subscription: StoredSubscription): Promise<void> {
    const { id, ...data } = subscription
    await this.transaction.subscription.upsert({ where: { id }, create: subscription, update: data })
  }

  async savePayment(payment: StoredPayment): Promise<void> {
    // `ON CONFLICT DO NOTHING` with no target: the event's own id and the payment's transaction each keep it to one row
    await this.transaction.billingPayment.createMany({ data: [payment], skipDuplicates: true })
  }

  async heldBy(userId: string): Promise<readonly StoredSubscription[]> {
    const rows = await this.transaction.subscription.findMany({
      where: { userId, state: HOLDING, mode: this.scope.mode },
      orderBy: { startedAt: 'desc' }
    })
    return rows.map(subscriptionOf)
  }

  async confirmPromoUse(checkoutId: string, subscriptionId: string, mode: PaymentMode, at: Date): Promise<void> {
    if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) return
    const held = await this.transaction.promoUse.findUnique({ where: { id: checkoutId }, select: { codeId: true } })
    if (held === null) return
    // The code's lock, the one its reservations take, so that a count of its uses never reads half of this confirmation
    await this.transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`promo-code:${held.codeId}`}))`
    await this.transaction.promoUse.updateMany({
      where: { id: checkoutId, state: 'reserved' },
      data: { state: 'used', subscriptionId, mode, usedAt: at }
    })
  }

  async discountCodeOf(subscriptionId: string): Promise<string | null> {
    const row = await this.transaction.subscription.findUnique({
      where: { id: subscriptionId },
      select: {
        id: true,
        gateway: true,
        gatewaySubscriptionId: true,
        mode: true,
        period: true,
        price: { select: { amountCents: true } }
      }
    })
    if (row === null) return null
    const found = await discountsOf(this.transaction, [
      {
        ...row,
        mode: row.mode as PaymentMode,
        period: row.period as PlanPeriod,
        priceCents: row.price.amountCents
      }
    ])
    return found.get(subscriptionId)?.code ?? null
  }

  async accountOpen(userId: string): Promise<boolean> {
    const user = await this.transaction.user.findUnique({
      where: { id: userId },
      select: { deletion: { select: { userId: true } } }
    })
    return user !== null && user.deletion === null
  }

  async followPlan(userId: string, at: Date): Promise<void> {
    await followPlan(this.transaction, userId, at)
  }
}

/**
 * The store of the billing in PostgreSQL: the tables `billing_checkouts`, `billing_events`, `billing_payments`, `subscriptions` and `buying_switch`, as one store of the
 * gateway reads them (its scope: the subscriptions of its mode, the events and the waiting plans of its gateway).
 */
export class PrismaBillingStore implements BillingStore {
  constructor(
    private readonly database: Database,
    private readonly scope: BillingScope
  ) {}

  async keepCheckout(checkout: StoredCheckout): Promise<void> {
    await this.database.billingCheckout.create({ data: checkout })
  }

  async keepEvent({ gateway, event, rawBody, receivedAt }: EventToKeep): Promise<boolean> {
    const { count } = await this.database.billingEvent.createMany({
      data: {
        gateway,
        id: event.id,
        gatewayKind: event.gatewayKind,
        kind: event.kind,
        mode: event.mode,
        occurredAt: event.occurredAt,
        event: JSON.parse(JSON.stringify(event)) as Prisma.InputJsonValue,
        rawBody,
        receivedAt
      },
      skipDuplicates: true
    })
    return count === 1
  }

  async unhandledEvents(receivedBefore: Date, most: number): Promise<readonly EventKey[]> {
    return this.database.billingEvent.findMany({
      where: { gateway: this.scope.gateway, handledAt: null, receivedAt: { lt: receivedBefore } },
      orderBy: { occurredAt: 'asc' },
      take: most,
      select: { gateway: true, id: true }
    })
  }

  async heldBy(userId: string): Promise<readonly StoredSubscription[]> {
    const rows = await this.database.subscription.findMany({
      where: { userId, state: HOLDING, mode: this.scope.mode },
      orderBy: { startedAt: 'desc' }
    })
    return rows.map(subscriptionOf)
  }

  async eventsOf(userId: string, most: number): Promise<readonly StoredEvent[]> {
    const { gateway } = this.scope
    const [subscriptions, checkouts] = await Promise.all([
      this.database.subscription.findMany({ where: { userId, gateway }, select: { gatewaySubscriptionId: true } }),
      this.database.billingCheckout.findMany({ where: { userId, gateway }, select: { id: true } })
    ])
    const ids = subscriptions.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)
    const checkoutIds = checkouts.map(({ id }) => id)
    if (ids.length === 0 && checkoutIds.length === 0) return []
    const rows = await this.database.$queryRaw<
      {
        id: string
        gateway_kind: string
        kind: string
        occurred_at: Date
        received_at: Date
        outcome: string | null
        raw_body: string
        event: Prisma.JsonValue
      }[]
    >`select id, gateway_kind, kind, occurred_at, received_at, outcome, raw_body, event from billing_events
      where gateway = ${gateway}
        and (event->'subscription'->>'subscriptionId' = any(${ids}) or event->'subscription'->>'checkoutId' = any(${checkoutIds}))
      order by received_at desc, id limit ${most}`
    // The outcome is written only from `EVENT_OUTCOME`
    return rows.map((row) => ({
      id: row.id,
      gatewayKind: row.gateway_kind,
      kind: row.kind,
      occurredAt: row.occurred_at,
      receivedAt: row.received_at,
      outcome: row.outcome as EventOutcome | null,
      rawBody: row.raw_body,
      event: eventOf(row.event)
    }))
  }

  async givenPlanOf(userId: string, at: Date): Promise<string | null> {
    const grant = await this.database.planGrant.findFirst({
      where: { userId, endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: at } }] },
      select: { planId: true }
    })
    return grant?.planId ?? null
  }

  async withNextDue(periodEndAfter: Date, periodEndBefore: Date, most: number): Promise<readonly StoredSubscription[]> {
    const rows = await this.database.subscription.findMany({
      where: {
        gateway: this.scope.gateway,
        state: 'active',
        nextPriceId: { not: null },
        periodEnd: { gt: periodEndAfter, lt: periodEndBefore }
      },
      orderBy: { periodEnd: 'asc' },
      take: most
    })
    return rows.map(subscriptionOf)
  }

  async heldAt(
    gateway: string,
    mode: PaymentMode,
    afterId: string | null,
    most: number
  ): Promise<readonly StoredSubscription[]> {
    const rows = await this.database.subscription.findMany({
      where: { gateway, mode, state: HOLDING, ...(afterId !== null && { id: { gt: afterId } }) },
      orderBy: { id: 'asc' },
      take: most
    })
    return rows.map(subscriptionOf)
  }

  async gatewayIdsOf(gateway: string, mode: PaymentMode): Promise<readonly string[]> {
    const rows = await this.database.subscription.findMany({
      where: { gateway, mode },
      select: { gatewaySubscriptionId: true }
    })
    return rows.map(({ gatewaySubscriptionId }) => gatewaySubscriptionId)
  }

  transaction<T>(work: (unit: BillingUnit) => Promise<T>): Promise<T> {
    // The catalog is read on the way, on another connection, and a lock may be waited for: more than Prisma's 5 seconds
    return this.database.$transaction((transaction) => work(new PrismaBillingUnit(transaction, this.scope)), {
      timeout: TRANSACTION_MS
    })
  }

  async buying(): Promise<StoredBuying> {
    const row = await this.database.buyingSwitch.findUnique({
      where: { id: SWITCH_ID },
      include: { admin: { select: { id: true, email: true } } }
    })
    if (row === null) return { position: BUYING.Closed, tagId: null, changedAt: null, changedBy: null }
    // The column is held to the three positions by a check of the table
    return {
      position: row.position as BuyingPosition,
      tagId: row.tagId,
      changedAt: row.changedAt,
      changedBy: row.admin
    }
  }

  async saveBuying(position: BuyingPosition, tagId: string | null, adminId: string, at: Date): Promise<void> {
    const data = { position, tagId, changedAt: at, changedBy: adminId }
    await this.database.buyingSwitch.upsert({
      where: { id: SWITCH_ID },
      create: { id: SWITCH_ID, ...data },
      update: data
    })
  }
}
