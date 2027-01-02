import { type ComparisonReport, SUBSCRIPTION_STATE } from '@quaerentor/contracts'
import { type Clock, describeError, type Notifier, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { EVENT_OUTCOME } from './billing-store.js'
import type { BillingStore } from './billing-store.js'
import {
  GATEWAY_EVENT,
  GatewayRefused,
  type GatewayEvent,
  type GatewayEventKind,
  type GatewaySubscription,
  type PaymentGateway,
  type PaymentLoss
} from './payment-gateway.js'
import type { StoredSubscription } from './subscription-rules.js'
import type { BillingWarnings, Subscriptions } from './subscriptions.js'

/** The token of `SubscriptionComparison` among the providers. */
export const SUBSCRIPTION_COMPARISON = Symbol('SubscriptionComparison')

/** The token of the comparison of the gateway's test store (17.15): each store is compared with its own subscriptions alone. */
export const TEST_SUBSCRIPTION_COMPARISON = Symbol('TestSubscriptionComparison')

/** How many subscriptions the store gives at a time: the pass reads them a page after another, so that none is held in memory whole. */
const PAGE_SIZE = 100

/** The name the gateway's kind of a comparison's event carries, which tells the admins and the log that a reading made it, not a webhook. */
const COMPARISON_KIND = 'comparison'

/** What the service tells of itself that the comparison needs. */
export type ComparisonTell = Pick<Notifier, 'tellAdmins'>

/** A pass that found nothing to read: no gateway is set, or another pass is running. */
const NOTHING: ComparisonReport | null = null

const none = (): ComparisonReport => ({ checked: 0, repaired: 0, serviceOnly: 0, gatewayOnly: 0, unreached: 0 })

/**
 * The kind of event that brings a subscription to the state the gateway reads: a later end of the period on an active one is a payment taken (a
 * renewal whose webhook was lost), the other states are what their events would have said, and a change of the plan alone is an update.
 */
function kindOfReading(held: StoredSubscription, there: GatewaySubscription): GatewayEventKind {
  switch (there.state) {
    case SUBSCRIPTION_STATE.Ended:
      return GATEWAY_EVENT.Ended
    case SUBSCRIPTION_STATE.Ending:
      return GATEWAY_EVENT.Cancelled
    case SUBSCRIPTION_STATE.PastDue:
      return GATEWAY_EVENT.PaymentFailed
    case SUBSCRIPTION_STATE.Active: {
      const later = there.periodEnd !== null && there.periodEnd.getTime() > (held.periodEnd?.getTime() ?? 0)
      return later ? GATEWAY_EVENT.Paid : GATEWAY_EVENT.Updated
    }
  }
}

/** Whether what the gateway reads differs from what the service keeps: the state, the plan and period (when the gateway names one it sells) or the end. */
function differs(held: StoredSubscription, there: GatewaySubscription): boolean {
  const otherPlan = there.plan !== null && (there.plan.planId !== held.planId || there.plan.period !== held.period)
  const otherEnd = there.periodEnd !== null && there.periodEnd.getTime() !== held.periodEnd?.getTime()
  return there.state !== held.state || otherPlan || otherEnd
}

/**
 * The event a reading stands for. Its id is the reading's own (the subscription and the moment), so that each reading is stored and handled once;
 * its time is the moment the gateway was asked, so that a webhook made after the reading and handled after it is not undone by it, and a late
 * webhook made before it finds the subscription already as told.
 */
function eventOfReading(
  held: StoredSubscription,
  there: GatewaySubscription,
  readAt: Date,
  loss: PaymentLoss | undefined
): GatewayEvent {
  return {
    id: `${COMPARISON_KIND}:${held.gatewaySubscriptionId}:${readAt.toISOString()}`,
    // A payment given back or taken back ends the plan at once, as its webhook does, whatever state the subscription is in at the gateway
    kind: loss ?? kindOfReading(held, there),
    gatewayKind: COMPARISON_KIND,
    occurredAt: readAt,
    mode: there.mode,
    subscription: there
  }
}

/**
 * The daily comparison of the service's subscriptions with the gateway's (task 17.12, record 0009). The gateway tries a webhook for about 7 hours and
 * then never again, so once a day every subscription that holds a plan is read at the gateway, and one whose state, plan or period's end differs is
 * brought to the gateway's by the same handlers as a webhook: its reading is stored as an event and handled once, in the order of the events by their
 * times, so a repair and a late webhook together change nothing twice. Nothing else is changed:
 * - a subscription known to one side only is told and never changed;
 * - a gateway that does not answer, or answers in part, changes no plan: what could not be read is left as it was;
 * - with no gateway set the pass does nothing and tells nobody;
 * - each subscription is read in the store of its own mode, and only the mode the gateway is set for is compared (17.15 runs both side by side);
 * - one pass runs at a time.
 */
export class SubscriptionComparison {
  private running = false

  constructor(
    private readonly store: BillingStore,
    private readonly gateway: PaymentGateway,
    private readonly subscriptions: Pick<Subscriptions, 'handle'>,
    private readonly admins: ComparisonTell,
    private readonly clock: Clock,
    private readonly warnings: BillingWarnings
  ) {}

  /** Whether a gateway is set that can be compared with. */
  get available(): boolean {
    return this.gateway.mode !== null
  }

  /**
   * The whole pass, which the job of the billing runs once a day: every subscription that holds a plan, then the subscriptions that only the gateway
   * knows. The admins are told what it repaired and what it found unmatched, and nothing when it found none. Nothing when no gateway is set or a
   * pass is running.
   */
  async compareAll(): Promise<ComparisonReport | null> {
    const mode = this.gateway.mode
    if (mode === null) return NOTHING
    return this.exclusive(async () => {
      const report = none()
      const losses = await this.readLosses()
      let after: string | null = null
      for (;;) {
        const page = await this.store.heldAt(this.gateway.name, mode, after, PAGE_SIZE)
        for (const held of page) await this.compareOne(held, report, losses)
        const last = page.at(-1)
        if (last === undefined || page.length < PAGE_SIZE) break
        after = last.id
      }
      await this.countGatewayOnly(report, mode)
      await this.tellAdmins(report)
      return report
    })
  }

  /** The pass for the subscriptions that hold a plan of one user, which an admin starts; the admins are told what it repaired. */
  async compareUser(userId: string): Promise<ComparisonReport | null> {
    const mode = this.gateway.mode
    if (mode === null) return NOTHING
    return this.exclusive(async () => {
      const report = none()
      const losses = await this.readLosses()
      for (const held of await this.store.heldBy(userId)) {
        if (held.gateway === this.gateway.name && held.mode === mode) await this.compareOne(held, report, losses)
      }
      await this.tellAdmins({ ...report, serviceOnly: 0 })
      return report
    })
  }

  /** Runs a pass when none is running; nothing otherwise. */
  private async exclusive(pass: () => Promise<ComparisonReport>): Promise<ComparisonReport | null> {
    if (this.running) return NOTHING
    this.running = true
    try {
      return await pass()
    } finally {
      this.running = false
    }
  }

  /** The payments given back or taken back, by subscription; none when the gateway cannot tell them whole (the refunds are then seen at the next pass). */
  private async readLosses(): Promise<ReadonlyMap<string, PaymentLoss>> {
    try {
      return await this.gateway.paymentLosses()
    } catch (error) {
      if (!(error instanceof GatewayRefused)) throw error
      this.warnings.warn(`The refunds and disputes of the gateway were not read: ${describeError(error)}`)
      return new Map()
    }
  }

  private async compareOne(
    held: StoredSubscription,
    report: ComparisonReport,
    losses: ReadonlyMap<string, PaymentLoss>
  ): Promise<void> {
    const readAt = this.clock.now()
    let there: GatewaySubscription | null
    try {
      there = await this.gateway.readSubscription(held.gatewaySubscriptionId)
    } catch (error) {
      if (!(error instanceof GatewayRefused)) throw error
      report.unreached += 1
      this.warnings.warn(
        `The subscription ${held.id} was not compared, the gateway did not answer: ${describeError(error)}`
      )
      return
    }
    report.checked += 1
    if (there === null) {
      report.serviceOnly += 1
      this.warnings.warn(`The subscription ${held.id} is known to the service only: the gateway does not know it`)
      return
    }
    const loss = losses.get(held.gatewaySubscriptionId)
    if (there.mode !== held.mode || (loss === undefined && !differs(held, there))) return
    const event = eventOfReading(held, there, readAt, loss)
    const key = { gateway: this.gateway.name, id: event.id }
    await this.store.keepEvent({ gateway: key.gateway, event, rawBody: JSON.stringify(event), receivedAt: readAt })
    if ((await this.subscriptions.handle(key)) !== EVENT_OUTCOME.Applied) return
    report.repaired += 1
    this.warnings.warn(
      `The subscription ${held.id} was ${held.state}, and the gateway reads it ${there.state}${loss === undefined ? '' : ` with a payment ${loss}`}: it was brought to the gateway's state`
    )
  }

  /** Counts the subscriptions that the gateway holds and the service has none of, by any state; a list that cannot be read whole counts none. */
  private async countGatewayOnly(report: ComparisonReport, mode: NonNullable<PaymentGateway['mode']>): Promise<void> {
    let there: readonly string[]
    try {
      there = await this.gateway.subscriptionIds()
    } catch (error) {
      if (!(error instanceof GatewayRefused)) throw error
      this.warnings.warn(`The subscriptions of the gateway were not listed: ${describeError(error)}`)
      return
    }
    const known = new Set(await this.store.gatewayIdsOf(this.gateway.name, mode))
    const only = there.filter((id) => !known.has(id))
    report.gatewayOnly = only.length
    for (const id of only)
      this.warnings.warn(`The subscription ${id} is known to the gateway only: the service has none`)
  }

  private async tellAdmins({ repaired, serviceOnly, gatewayOnly }: ComparisonReport): Promise<void> {
    if (repaired + serviceOnly + gatewayOnly === 0) return
    await this.admins.tellAdmins({
      kind: NOTIFICATION_KIND.SubscriptionsRepaired,
      params: { repaired, serviceOnly, gatewayOnly }
    })
  }
}
