import type { PendingDeletion } from '@quaerentor/contracts'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { AccountDeletions } from '../../account-data/index.js'
import type { AccountErasure } from '../../account-data/index.js'

/** The token of `PendingDeletions` among the providers. */
export const PENDING_DELETIONS = Symbol('PendingDeletions')

/** Why an action on a pending deletion was refused. */
export const DELETION_REFUSAL = { NotFound: 'not-found', IsAdmin: 'is-admin' } as const
export type DeletionRefusal = (typeof DELETION_REFUSAL)[keyof typeof DELETION_REFUSAL]

/** A pending deletion as the store reads it, with its user. */
export interface PendingDeletionRecord {
  readonly userId: string
  readonly email: string | null
  readonly name: string | null
  readonly requestedAt: Date
  readonly eraseAt: Date
  /** Whether the user holds a role of the admin area. */
  readonly admin: boolean
}

/** The deletions that wait, as the admin area reads them. */
export interface PendingDeletionStore {
  /** Every deletion that waits, the earliest erasure first. */
  list(): Promise<readonly PendingDeletionRecord[]>
  find(userId: string): Promise<PendingDeletionRecord | null>
}

/**
 * The pending deletions in the admin area (task 13.11): the list, the erasure before the time, and the cancelling of a deletion. Each route that
 * calls it is guarded by `users.deletion`.
 */
export class PendingDeletions {
  constructor(
    private readonly store: PendingDeletionStore,
    private readonly deletions: Pick<AccountDeletions, 'cancel'>,
    private readonly erasure: Pick<AccountErasure, 'eraseNow'>
  ) {}

  async list(): Promise<PendingDeletion[]> {
    return (await this.store.list()).map(({ requestedAt, eraseAt, ...rest }) => ({
      ...rest,
      requestedAt: requestedAt.toISOString(),
      eraseAt: eraseAt.toISOString()
    }))
  }

  /**
   * Erases the account now. An account that holds a role is not erased, the last super-admin's included (I-64): its roles are taken first.
   * Throws an `IdentityUnavailable` when the pool does not answer; the account is due from then on, and the next hourly pass finishes it.
   */
  async eraseNow(userId: string): Promise<Result<void, DeletionRefusal>> {
    const found = await this.store.find(userId)
    if (found === null) return failed(DELETION_REFUSAL.NotFound)
    if (found.admin) return failed(DELETION_REFUSAL.IsAdmin)
    return (await this.erasure.eraseNow(userId)) ? succeeded(undefined) : failed(DELETION_REFUSAL.NotFound)
  }

  /** Cancels the deletion; not found when there is none, or its time has come and the account is gone or going. */
  async cancel(userId: string): Promise<Result<void, DeletionRefusal>> {
    return (await this.deletions.cancel(userId)) ? succeeded(undefined) : failed(DELETION_REFUSAL.NotFound)
  }
}
