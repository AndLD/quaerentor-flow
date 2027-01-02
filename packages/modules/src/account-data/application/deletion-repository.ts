/** A deletion a user asked for, as the store keeps it. */
export interface StoredDeletion {
  readonly userId: string
  readonly requestedAt: Date
  /** When the data is erased. */
  readonly eraseAt: Date
  /** The record of the kept refresh token; none when the asking session's token could not be opened. */
  readonly refreshToken: string | null
}

/** The store of the deletions that wait for their time; one row a user. */
export interface DeletionRepository {
  /** Keeps the deletion unless the user has one already, and gives the one the user has now, with whether this call made it. */
  request(deletion: StoredDeletion): Promise<{ readonly deletion: StoredDeletion; readonly made: boolean }>
  find(userId: string): Promise<StoredDeletion | null>
  /**
   * Removes the user's deletion and gives it, or nothing when there is none or its time has come at `now`: the erasure may have deleted the
   * person at the provider by then, and an account no one can sign in to is not worth keeping.
   */
  cancel(userId: string, now: Date): Promise<StoredDeletion | null>
  /** Brings the erasure forward to `at`, from which on it is not cancelled; a deletion that is due already stays as it is. */
  bringForward(userId: string, at: Date): Promise<void>
  /** The ids of the users whose erasure is due at `now`, the earliest first. */
  due(now: Date): Promise<string[]>
  /** The deletions whose erasure comes after `from` and not after `to`, with their time. */
  within(from: Date, to: Date): Promise<{ readonly userId: string; readonly eraseAt: Date }[]>
}

/** The rows of a user, which the erasure removes. */
export interface ErasureStore {
  /** The key of the user's avatar in the file storage, or nothing. */
  avatarKeyOf(userId: string): Promise<string | null>
  /** The keys of the pictures of the public profiles of every bot of the user, the deleted ones too (task 25.2). */
  botImageKeysOf(userId: string): Promise<readonly string[]>
  /** The keys of the pictures of the user's reports to the support, whoever wrote the message they are in (task 18.2). */
  supportPictureKeysOf(userId: string): Promise<readonly string[]>
  /**
   * Erases the user and what is theirs in one transaction that holds the deletion's row, so that a cancel at the same moment wins or loses
   * as a whole. Only a deletion whose time has come at `due` counts. False when there is nothing to erase: the deletion is gone (cancelled,
   * or erased by another pass) or not due.
   */
  erase(userId: string, due: Date): Promise<boolean>
}
