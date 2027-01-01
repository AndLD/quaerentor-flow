import { PLAN_PERIOD, type ChangePlan, type PlanPeriod } from '@quaerentor/contracts'
import type { CatalogStore, NewPrice, StoredPlan, StoredPrice } from '../../src/billing/application/plan-catalog.js'

/** A catalog kept in memory, as the store keeps it: a price is never edited, and a retired one stays readable by its id. */
export class MemoryCatalog implements CatalogStore {
  readonly prices: StoredPrice[] = []
  readonly retired = new Set<string>()
  readonly rows: { id: string; name: string; position: number; visible: boolean }[] = []

  constructor(plans: readonly { id: string; name: string; prices?: readonly [number, number]; visible?: boolean }[]) {
    plans.forEach(({ id, name, prices, visible }, index) => {
      this.rows.push({ id, name, position: index + 1, visible: visible ?? true })
      if (prices !== undefined) {
        this.add(id, PLAN_PERIOD.Month, prices[0], `${id}-month`)
        this.add(id, PLAN_PERIOD.Year, prices[1], `${id}-year`)
      }
    })
  }

  private add(planId: string, period: PlanPeriod, amountCents: number, id: string): void {
    this.prices.push({
      id,
      planId,
      period,
      amountCents,
      currency: 'USD',
      gateway: null,
      gatewayPriceId: null,
      createdAt: new Date('2027-01-01T00:00:00Z')
    })
  }

  plans(): Promise<readonly StoredPlan[]> {
    const current = (planId: string, period: PlanPeriod): StoredPrice | null =>
      this.prices.find((price) => price.planId === planId && price.period === period && !this.retired.has(price.id)) ??
      null
    return Promise.resolve(
      [...this.rows]
        .sort((a, b) => a.position - b.position)
        .map((row) => ({
          ...row,
          prices: {
            [PLAN_PERIOD.Month]: current(row.id, PLAN_PERIOD.Month),
            [PLAN_PERIOD.Year]: current(row.id, PLAN_PERIOD.Year)
          }
        }))
    )
  }

  update(planId: string, change: ChangePlan): Promise<boolean> {
    const row = this.rows.find((each) => each.id === planId)
    if (row === undefined) return Promise.resolve(false)
    row.name = change.name
    row.visible = change.visible
    return Promise.resolve(true)
  }

  reorder(ids: readonly string[]): Promise<void> {
    ids.forEach((id, index) => {
      const row = this.rows.find((each) => each.id === id)
      if (row !== undefined) row.position = index + 1
    })
    return Promise.resolve()
  }

  replacePrices(planId: string, prices: readonly NewPrice[], _adminId: string, at: Date): Promise<void> {
    for (const price of prices) {
      this.prices
        .filter((old) => old.planId === planId && old.period === price.period && !this.retired.has(old.id))
        .forEach((old) => this.retired.add(old.id))
      this.prices.push({ ...price, planId, currency: 'USD', createdAt: at })
    }
    return Promise.resolve()
  }

  priceById(id: string): Promise<StoredPrice | null> {
    return Promise.resolve(this.prices.find((price) => price.id === id) ?? null)
  }
}
