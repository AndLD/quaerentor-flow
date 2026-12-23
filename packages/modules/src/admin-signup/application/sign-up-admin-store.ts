/** A person of the waiting list, as the admin area reads them. */
export interface WaitingRecord {
  readonly id: string
  readonly email: string | null
  readonly name: string | null
  readonly createdAt: Date
}

/** A group of the waiting list let in at once, as it is kept. */
export interface WaitlistGroupRecord {
  readonly id: string
  readonly admittedAt: Date
  readonly requested: number
  readonly size: number
  /** Of its members, those who saw their first post and those who chose real work. */
  readonly firstPost: number
  readonly realWork: number
}

/** What the admin area reads and removes of the accounts around the sign-up. */
export interface SignUpAdminStore {
  /** The accounts that count against a cap: the active ones. */
  activeAccounts(): Promise<number>
  /** The people who wait. */
  waitingCount(): Promise<number>
  /** The longest-waiting first, at most `limit`. */
  waiting(limit: number): Promise<WaitingRecord[]>
  /** The people who wait with an email the identity provider confirmed: the only ones a number lets in. */
  confirmedWaitingCount(): Promise<number>
  /** The first `limit` of those, the longest-waiting first. */
  nextConfirmedWaiting(limit: number): Promise<WaitingRecord[]>
  /** Whether the account still waits. */
  isWaiting(userId: string): Promise<boolean>
  /** Keeps a group with the people it let in. */
  recordGroup(group: { id: string; at: Date; requested: number; members: readonly string[] }): Promise<void>
  /** The groups, the newest first, at most `limit`. */
  groups(limit: number): Promise<WaitlistGroupRecord[]>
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
