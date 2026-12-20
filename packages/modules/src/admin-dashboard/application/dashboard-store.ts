import type { FailedRun } from '@quaerentor/contracts'

/** A run that failed or delivered nothing, as the dashboard reads it. */
export type FailedRunRecord = Omit<FailedRun, 'at'> & { readonly at: Date }

export interface RunsSince {
  readonly total: number
  readonly failed: number
  /** The newest of the failed ones, `size` of them at most. */
  readonly failures: readonly FailedRunRecord[]
}

/** The store the dashboard reads the runs, the runner groups and its own size from. */
export interface DashboardStore {
  runsSince(since: Date, size: number): Promise<RunsSince>
  /** The runner groups that a bot is in. */
  runnerGroups(): Promise<readonly string[]>
  /** The bytes the database takes. */
  databaseBytes(): Promise<number>
  /** Whether the admins set a cap of users and the active accounts have reached it. */
  userCapReached(): Promise<boolean>
  /** The emails sent since a time, and how many of them bounced and how many were complained of. */
  emailRates(since: Date): Promise<{ sent: number; bounced: number; complained: number }>
}
