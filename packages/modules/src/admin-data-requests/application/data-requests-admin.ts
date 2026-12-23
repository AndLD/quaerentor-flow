import {
  ADMIN_DATA_REQUEST_HOSTS,
  DATA_REQUEST_DAYS_KEPT,
  blockedDomainOf,
  type BlockedDomainList,
  type DataRequestHostList
} from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { dayOf, domainsOf } from '../../search/index.js'
import type { DataRequestsAdminStore } from './data-requests-admin-store.js'

/** The token of `DataRequestsAdmin` among the providers. */
export const DATA_REQUESTS_ADMIN = Symbol('DataRequestsAdmin')

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The users' data requests in the admin area (task 13.10): the outside domains they called in the last 30 days with their failures and refusals,
 * and the global block list of domains, which the guards of `DataRequests` read at each request.
 */
export class DataRequestsAdmin {
  constructor(
    private readonly store: DataRequestsAdminStore,
    private readonly clock: Clock
  ) {}

  async hosts(): Promise<DataRequestHostList> {
    const since = new Date(dayOf(this.clock.now()).getTime() - (DATA_REQUEST_DAYS_KEPT - 1) * DAY_MS)
    const [{ hosts, total }, blocked] = await Promise.all([
      this.store.hosts(since, ADMIN_DATA_REQUEST_HOSTS),
      this.store.blocked()
    ])
    const names = new Set(blocked.map(({ domain }) => domain))
    return {
      days: DATA_REQUEST_DAYS_KEPT,
      total,
      hosts: hosts.map(({ lastProblem, ...totals }) => ({
        ...totals,
        lastProblem: lastProblem && { ...lastProblem, at: lastProblem.at.toISOString() },
        blocked: domainsOf(totals.host).some((domain) => names.has(domain))
      }))
    }
  }

  async blocked(): Promise<BlockedDomainList> {
    return {
      domains: (await this.store.blocked()).map(({ domain, blockedAt }) => ({
        domain,
        blockedAt: blockedAt.toISOString()
      }))
    }
  }

  /** The list after `text` is put on it; nothing when the text is no domain name. */
  async block(text: string): Promise<BlockedDomainList | null> {
    const domain = blockedDomainOf(text)
    if (domain === null) return null
    await this.store.block(domain, this.clock.now())
    return this.blocked()
  }

  /** The list after `domain` is off it; nothing when it was not on it. */
  async unblock(domain: string): Promise<BlockedDomainList | null> {
    return (await this.store.unblock(domain)) ? this.blocked() : null
  }
}
