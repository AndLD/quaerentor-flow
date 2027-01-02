import { PLAN_PERIOD, type ChangePlan, type PlanPeriod } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { CatalogStore, NewPrice, StoredPlan, StoredPrice } from '../application/plan-catalog.js'

interface PriceRow {
  readonly id: string
  readonly planId: string
  readonly period: string
  readonly amountCents: number
  readonly currency: string
  readonly gateway: string | null
  readonly gatewayPriceId: string | null
  readonly createdAt: Date
}

const priceOf = (row: PriceRow): StoredPrice => ({
  id: row.id,
  planId: row.planId,
  // The column is held to these two values by a check of the table
  period: row.period as PlanPeriod,
  amountCents: row.amountCents,
  currency: row.currency,
  gateway: row.gateway,
  gatewayPriceId: row.gatewayPriceId,
  createdAt: row.createdAt
})

/** The catalog in the store: the tables `plans` and `plan_prices`. */
export class PrismaCatalogStore implements CatalogStore {
  constructor(private readonly database: Database) {}

  async plans(): Promise<readonly StoredPlan[]> {
    const rows = await this.database.plan.findMany({
      orderBy: { position: 'asc' },
      include: { prices: { where: { retiredAt: null } } }
    })
    return rows.map((row) => {
      const current = (period: PlanPeriod): StoredPrice | null => {
        const found = row.prices.find((price) => price.period === period)
        return found === undefined ? null : priceOf(found)
      }
      return {
        id: row.id,
        name: row.name,
        position: row.position,
        visible: row.visible,
        prices: { [PLAN_PERIOD.Month]: current(PLAN_PERIOD.Month), [PLAN_PERIOD.Year]: current(PLAN_PERIOD.Year) }
      }
    })
  }

  async update(planId: string, change: ChangePlan, at: Date): Promise<boolean> {
    const { count } = await this.database.plan.updateMany({
      where: { id: planId },
      data: { name: change.name, visible: change.visible, updatedAt: at }
    })
    return count > 0
  }

  async reorder(ids: readonly string[], at: Date): Promise<void> {
    await this.database.$transaction(
      ids.map((id, index) => this.database.plan.update({ where: { id }, data: { position: index + 1, updatedAt: at } }))
    )
  }

  async replacePrices(planId: string, prices: readonly NewPrice[], adminId: string, at: Date): Promise<void> {
    await this.database.$transaction([
      ...prices.map(({ period }) =>
        this.database.planPrice.updateMany({ where: { planId, period, retiredAt: null }, data: { retiredAt: at } })
      ),
      ...prices.map((price) =>
        this.database.planPrice.create({
          data: {
            id: price.id,
            planId,
            period: price.period,
            amountCents: price.amountCents,
            gateway: price.gateway,
            gatewayPriceId: price.gatewayPriceId,
            createdAt: at,
            createdBy: adminId
          }
        })
      )
    ])
  }

  async priceById(id: string): Promise<StoredPrice | null> {
    const row = await this.database.planPrice.findUnique({ where: { id } })
    return row === null ? null : priceOf(row)
  }
}
