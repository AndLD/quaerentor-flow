/** A person of the waiting list, as the admin area reads them. */
export interface WaitingRecord {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly createdAt: Date
}

/** What the admin area reads and removes of the accounts around the sign-up. */
export interface SignUpAdminStore {
  /** The accounts that count against a cap: the active ones. */
  activeAccounts(): Promise<number>
  /** The people who wait. */
  waitingCount(): Promise<number>
  /** The longest-waiting first, at most `limit`. */
  waiting(limit: number): Promise<WaitingRecord[]>
  /**
   * Whether the account may be removed now: it waits, and holds no role and has no bot or run, which are the conditions of `removeWaiting`
   * too, so that a person it refuses keeps their sessions.
   */
  isRemovable(userId: string): Promise<boolean>
  /**
   * Deletes the account of a person who waits, and nothing of anyone else: one who is active, blocked, holds a role or has a bot is never
   * deleted here. False when nothing was deleted.
   */
  removeWaiting(userId: string): Promise<boolean>
}
