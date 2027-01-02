import type { Database } from '../../database/index.js'
import type { SalesRequestStore, StoredSalesRequest } from '../application/sales-requests.js'

/** The requests of the form "Contact sales" in the store: the table `sales_requests`. */
export class PrismaSalesRequestStore implements SalesRequestStore {
  constructor(private readonly database: Database) {}

  count(): Promise<number> {
    return this.database.salesRequest.count()
  }

  async add(request: StoredSalesRequest): Promise<void> {
    await this.database.salesRequest.create({ data: request })
  }

  async all(): Promise<readonly StoredSalesRequest[]> {
    return this.database.salesRequest.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
  }

  async delete(id: string): Promise<boolean> {
    const { count } = await this.database.salesRequest.deleteMany({ where: { id } })
    return count > 0
  }
}
