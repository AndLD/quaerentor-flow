import {
  type AdminPlan,
  type AdminPlans,
  type AdminPrice,
  type ChangePlan,
  PLAN_PERIOD,
  type PlanPeriod,
  type PlanLimits,
  type Plans,
  PRICE_CURRENCY,
  type PublicPrice,
  type SetPlanPrices
} from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { isPricedPlan, type Limits } from '../../plans/index.js'
import { GatewayRefused, type PaymentGateway } from './payment-gateway.js'

/** The token of `PlanCatalog` among the providers. */
export const PLAN_CATALOG = Symbol('PlanCatalog')

/** A price as it is kept. A price is never edited: it is made, and later retired by the one that takes its place. */
export interface StoredPrice {
  readonly id: string
  readonly planId: string
  readonly period: PlanPeriod
  readonly amountCents: number
  readonly currency: string
  readonly gateway: string | null
  readonly gatewayPriceId: string | null
  readonly createdAt: Date
}

/** A plan of the catalog as it is kept, with its current price of each period. */
export interface StoredPlan {
  readonly id: string
  readonly name: string
  readonly position: number
  readonly visible: boolean
  readonly prices: Readonly<Record<PlanPeriod, StoredPrice | null>>
}

/** A price to keep: the one that takes the place of the plan's current price of its period. */
export interface NewPrice {
  readonly id: string
  readonly period: PlanPeriod
  readonly amountCents: number
  readonly gateway: string | null
  readonly gatewayPriceId: string | null
}

/** Where the catalog is kept. */
export interface CatalogStore {
  /** Every plan in the order the website shows, with its current prices. */
  plans(): Promise<readonly StoredPlan[]>
  /** Sets the name and the visibility; false when there is no such plan. */
  update(planId: string, change: ChangePlan, at: Date): Promise<boolean>
  /** Gives the plans the places 1, 2, … in the order of the ids, which name every plan. */
  reorder(ids: readonly string[], at: Date): Promise<void>
  /** Retires the plan's current price of each named period and keeps the new one in its place, all or nothing. */
  replacePrices(planId: string, prices: readonly NewPrice[], adminId: string, at: Date): Promise<void>
  /** A price by its id, the retired ones too: what a subscription that was made at it still pays. */
  priceById(id: string): Promise<StoredPrice | null>
}

/** Why a change of the catalog was refused. */
export const CATALOG_FAILURE = {
  NotFound: 'not-found',
  /** The free plan, and the custom plan that is agreed with each customer, have no price to set. */
  FreePlan: 'free-plan',
  /** The list of the order does not name each plan once. */
  WrongOrder: 'wrong-order',
  /** The gateway refused to make the price: nothing was changed. */
  GatewayRefused: 'gateway-refused'
} as const
export type CatalogFailure = (typeof CATALOG_FAILURE)[keyof typeof CATALOG_FAILURE]

/** The limits as an admin sets them on the page Plans: the same store as the page Defaults. */
export type SavePlanLimits = (plan: string, limits: PlanLimits, at: Date) => Promise<void>

/** What the catalog reads of the limits: those that hold for a plan now. */
export interface PlanLimitsReader {
  limitsOfPlan(plan: string): Promise<Limits>
}

const publicPriceOf = (price: StoredPrice | null): PublicPrice | null =>
  price === null ? null : { amountCents: price.amountCents, currency: PRICE_CURRENCY }

const adminPriceOf = (price: StoredPrice | null): AdminPrice | null =>
  price === null
    ? null
    : {
        id: price.id,
        amountCents: price.amountCents,
        currency: PRICE_CURRENCY,
        since: price.createdAt.toISOString(),
        atGateway: price.gatewayPriceId !== null
      }

/**
 * The plans as a catalog (task 17.2): their names, order and visibility, and their prices. What a plan gives is its limits, which an admin sets on
 * the page Plans or Defaults and which are read from where they are kept. A changed price is a new price, made at the gateway through its port; the
 * old one is retired and stays readable by its id, so that a subscription made at it keeps it (Q29). The service never changes what a user pays.
 */
export class PlanCatalog {
  constructor(
    private readonly store: CatalogStore,
    private readonly gateway: Pick<PaymentGateway, 'makePrice'>,
    private readonly limits: PlanLimitsReader,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly saveLimits: SavePlanLimits
  ) {}

  /** The plans the website shows: those an admin did not hide, in their order. */
  async listPublic(): Promise<Plans> {
    const visible = (await this.store.plans()).filter((plan) => plan.visible)
    return {
      plans: await Promise.all(
        visible.map(async (plan) => ({
          id: plan.id,
          name: plan.name,
          limits: await this.limits.limitsOfPlan(plan.id),
          prices: { month: publicPriceOf(plan.prices.month), year: publicPriceOf(plan.prices.year) }
        }))
      )
    }
  }

  /** Every plan, the hidden ones too, for the admin area. */
  async listForAdmin(): Promise<AdminPlans> {
    return { plans: await Promise.all((await this.store.plans()).map((plan) => this.adminPlanOf(plan))) }
  }

  async change(planId: string, change: ChangePlan): Promise<Result<AdminPlan, CatalogFailure>> {
    if (!(await this.store.update(planId, change, this.clock.now()))) return failed(CATALOG_FAILURE.NotFound)
    return this.planOf(planId)
  }

  /** Puts the plans in the order of the ids, which must name each plan of the catalog once. */
  async reorder(ids: readonly string[]): Promise<Result<AdminPlans, CatalogFailure>> {
    const known = (await this.store.plans()).map((plan) => plan.id)
    if (ids.length !== known.length || new Set(ids).size !== ids.length || !known.every((id) => ids.includes(id))) {
      return failed(CATALOG_FAILURE.WrongOrder)
    }
    await this.store.reorder(ids, this.clock.now())
    return succeeded(await this.listForAdmin())
  }

  /**
   * Sets the prices of a paid plan. A period whose amount did not change keeps its price; one that changed gets a new price, made at the gateway first,
   * so that a refusal leaves everything as it was, and then kept in place of the old one.
   */
  async setPrices(planId: string, prices: SetPlanPrices, adminId: string): Promise<Result<AdminPlan, CatalogFailure>> {
    const plan = (await this.store.plans()).find((each) => each.id === planId)
    if (plan === undefined) return failed(CATALOG_FAILURE.NotFound)
    if (!isPricedPlan(planId)) return failed(CATALOG_FAILURE.FreePlan)
    const wanted: Record<PlanPeriod, number> = {
      [PLAN_PERIOD.Month]: prices.monthCents,
      [PLAN_PERIOD.Year]: prices.yearCents
    }
    const made: NewPrice[] = []
    for (const period of Object.values(PLAN_PERIOD)) {
      if (plan.prices[period]?.amountCents === wanted[period]) continue
      const id = this.newId()
      try {
        const known = await this.gateway.makePrice({
          priceId: id,
          planId,
          period,
          amountCents: wanted[period],
          currency: PRICE_CURRENCY
        })
        made.push({
          id,
          period,
          amountCents: wanted[period],
          gateway: known?.gateway ?? null,
          gatewayPriceId: known?.gatewayPriceId ?? null
        })
      } catch (error) {
        if (error instanceof GatewayRefused) return failed(CATALOG_FAILURE.GatewayRefused)
        throw error
      }
    }
    if (made.length > 0) await this.store.replacePrices(planId, made, adminId, this.clock.now())
    return this.planOf(planId)
  }

  /** Sets the limits of a plan, in the store that the page Defaults writes too; they hold for the next use of them. */
  async changeLimits(planId: string, limits: PlanLimits): Promise<Result<AdminPlan, CatalogFailure>> {
    const plan = (await this.store.plans()).find((each) => each.id === planId)
    if (plan === undefined) return failed(CATALOG_FAILURE.NotFound)
    await this.saveLimits(planId, limits, this.clock.now())
    return this.planOf(planId)
  }

  /** Whether a plan is one of the catalog, hidden or not. */
  async has(planId: string): Promise<boolean> {
    return (await this.store.plans()).some((plan) => plan.id === planId)
  }

  /** Whether the website shows a plan now: the plan of the catalog that an admin has not hidden. */
  async isShown(planId: string): Promise<boolean> {
    return (await this.store.plans()).some((plan) => plan.id === planId && plan.visible)
  }

  /** A price by its id, the retired ones too: the amount a subscription made at it pays, whatever the plan costs now. */
  priceById(id: string): Promise<StoredPrice | null> {
    return this.store.priceById(id)
  }

  /** The price that a subscription made now pays for a plan and a period; nothing for a plan with no price. */
  async currentPrice(planId: string, period: PlanPeriod): Promise<StoredPrice | null> {
    return (await this.store.plans()).find((plan) => plan.id === planId)?.prices[period] ?? null
  }

  private async planOf(planId: string): Promise<Result<AdminPlan, CatalogFailure>> {
    const plan = (await this.store.plans()).find((each) => each.id === planId)
    return plan === undefined ? failed(CATALOG_FAILURE.NotFound) : succeeded(await this.adminPlanOf(plan))
  }

  private async adminPlanOf(plan: StoredPlan): Promise<AdminPlan> {
    return {
      id: plan.id,
      name: plan.name,
      position: plan.position,
      visible: plan.visible,
      paid: isPricedPlan(plan.id),
      limits: await this.limits.limitsOfPlan(plan.id),
      prices: { month: adminPriceOf(plan.prices.month), year: adminPriceOf(plan.prices.year) }
    }
  }
}
