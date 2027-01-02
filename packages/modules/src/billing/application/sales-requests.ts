import type { ContactSales, SalesRequest } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'

/** The token of `SalesRequests` among the providers. */
export const SALES_REQUESTS = Symbol('SalesRequests')

/**
 * The most requests that wait for an answer at once. The form is open to visitors, so what it keeps has a ceiling: past it a new request is refused
 * until an admin has answered and deleted some.
 */
export const MOST_WAITING_REQUESTS = 200

/** A request as it is kept. */
export interface StoredSalesRequest {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly message: string
  readonly createdAt: Date
}

/** Where the requests are kept. */
export interface SalesRequestStore {
  /** How many requests wait. */
  count(): Promise<number>
  add(request: StoredSalesRequest): Promise<void>
  /** Every request, the oldest first. */
  all(): Promise<readonly StoredSalesRequest[]>
  /** Deletes a request; false when there is none of that id. */
  delete(id: string): Promise<boolean>
}

/** Why a request was not kept or deleted. */
export const SALES_REQUEST_FAILURE = { Full: 'full', NotFound: 'not-found' } as const
export type SalesRequestFailure = (typeof SALES_REQUEST_FAILURE)[keyof typeof SALES_REQUEST_FAILURE]

const requestOf = ({ id, name, email, message, createdAt }: StoredSalesRequest): SalesRequest => ({
  id,
  name,
  email,
  message,
  createdAt: createdAt.toISOString()
})

/**
 * The requests of the form "Contact sales" (task 17.10). What a visitor wrote is outside text and personal data: it is kept as it came (the contract
 * has cut it to length), shown to an admin as text, never logged and never sent on, and deleted by an admin once it is answered.
 */
export class SalesRequests {
  constructor(
    private readonly store: SalesRequestStore,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  /** Keeps a request, or refuses it while too many wait. */
  async send(request: ContactSales): Promise<Result<void, SalesRequestFailure>> {
    if ((await this.store.count()) >= MOST_WAITING_REQUESTS) return failed(SALES_REQUEST_FAILURE.Full)
    await this.store.add({ id: this.newId(), ...request, createdAt: this.clock.now() })
    return succeeded(undefined)
  }

  async waiting(): Promise<readonly SalesRequest[]> {
    return (await this.store.all()).map(requestOf)
  }

  /** Deletes a request and gives the ones that still wait. */
  async delete(id: string): Promise<Result<readonly SalesRequest[], SalesRequestFailure>> {
    if (!(await this.store.delete(id))) return failed(SALES_REQUEST_FAILURE.NotFound)
    return succeeded(await this.waiting())
  }
}
