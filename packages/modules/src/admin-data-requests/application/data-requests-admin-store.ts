import type { DataRequestProblemKind, DataRequestReason } from '@quaerentor/contracts'

/** What the calls to one outside domain came to in the days kept, as the store sums them. */
export interface HostTotals {
  readonly host: string
  readonly calls: number
  readonly failures: number
  readonly refusals: number
  /** The last call that went wrong; none when none did. */
  readonly lastProblem: {
    readonly kind: DataRequestProblemKind
    readonly reason: DataRequestReason
    readonly status: number | null
    readonly at: Date
  } | null
}

/** A domain of the block list. */
export interface BlockedDomainRecord {
  readonly domain: string
  readonly blockedAt: Date
}

/** What the admin area reads and keeps of the data requests: the ledger of the calls, and the global block list of domains. */
export interface DataRequestsAdminStore {
  /** The domains called since `since` (a day), the ones with the most problems first, at most `limit`, and how many were called in all. */
  hosts(since: Date, limit: number): Promise<{ hosts: HostTotals[]; total: number }>
  /** The block list, the newest first. */
  blocked(): Promise<BlockedDomainRecord[]>
  /** Puts a domain on the block list; one already there stays as it is. */
  block(domain: string, at: Date): Promise<void>
  /** Takes a domain off the list; false when it was not there. */
  unblock(domain: string): Promise<boolean>
}
