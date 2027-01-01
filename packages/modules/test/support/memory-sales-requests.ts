import type { SalesRequestStore, StoredSalesRequest } from '../../src/billing/application/sales-requests.js'

/** The requests of "Contact sales" kept in memory, oldest first as the store gives them. */
export class MemorySalesRequests implements SalesRequestStore {
  readonly rows: StoredSalesRequest[] = []

  count(): Promise<number> {
    return Promise.resolve(this.rows.length)
  }

  add(request: StoredSalesRequest): Promise<void> {
    this.rows.push(request)
    return Promise.resolve()
  }

  all(): Promise<readonly StoredSalesRequest[]> {
    return Promise.resolve([...this.rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()))
  }

  delete(id: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => row.id === id)
    if (index < 0) return Promise.resolve(false)
    this.rows.splice(index, 1)
    return Promise.resolve(true)
  }
}
