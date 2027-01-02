import { ERASURE_TASK, erasureQueue } from '@quaerentor/contracts'
import { type Clock, type JobQueue, NOTIFICATION_KIND, type Notifier, describeError } from '@quaerentor/kernel'
import { IDENTITY_REFUSAL, IdentityRefused, type Identity } from '../../accounts/index.js'
import type { FileStorage } from '../../accounts/index.js'
import type { DeletionRepository, ErasureStore } from './deletion-repository.js'
import { openedToken, type TokenCipher } from './deletion-token.js'
import type { Warnings } from './warnings.js'

/** The token of `AccountErasure` among the providers. */
export const ACCOUNT_ERASURE = Symbol('AccountErasure')

/** The pass that erases the accounts whose time has come: once an hour. */
/** A person is reminded this long before their account is erased. */
export const REMINDER_MS = 86_400_000

const ERASURE_SCHEDULE = { cron: '30 * * * *', timeZone: 'UTC' }

/** What the erasure asks of the identity: a new access token for the kept refresh token, and the user's own deletion with it. */
export interface ErasureIdentity {
  readonly provider: Pick<Identity['provider'], 'refresh'>
  readonly own: Pick<Identity['own'], 'deleteIdentity'>
  readonly cipher: Pick<TokenCipher, 'decrypt'>
}

/**
 * The erasure of the accounts whose deletion has waited its 30 days (task 12.18, record 0004). The API runs it, since only the API has the
 * key that opens the kept token, the file storage and the pool's client. For one account: the pool's user, the avatar's file, and then
 * the rows in one transaction. Each step is safe to do again, so a pass that stopped in the middle is finished by the next one; the posts
 * in the channels are never touched.
 */
export class AccountErasure {
  constructor(
    private readonly deletions: DeletionRepository,
    private readonly store: ErasureStore,
    private readonly identity: ErasureIdentity,
    private readonly files: Pick<FileStorage, 'delete'>,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly warnings: Warnings,
    private readonly notifier: Pick<Notifier, 'tell'>
  ) {}

  /** The repeated job that runs the pass, which the API keeps in the queue at its start (a lost Redis is a restart). */
  scheduleErasure(): Promise<void> {
    return this.queue.schedule(erasureQueue, ERASURE_TASK.EraseDue, ERASURE_SCHEDULE, { task: ERASURE_TASK.EraseDue })
  }

  /** Erases every account that is due; one that fails is left for the next pass and never stops the others. */
  async eraseDue(): Promise<void> {
    const now = this.clock.now()
    for (const userId of await this.deletions.due(now)) {
      await this.erase(userId, now).catch((error: unknown) => {
        this.warnings.warn(
          `The erasure of account ${userId} stopped, and goes on at the next pass: ${describeError(error)}`
        )
      })
    }
    await this.remind(now)
  }

  /** Tells the people whose account will be erased within a day, once each (the key names the time of the erasure, so a pass tells it again to no one). */
  private async remind(now: Date): Promise<void> {
    for (const { userId, eraseAt } of await this.deletions.within(now, new Date(now.getTime() + REMINDER_MS))) {
      await this.notifier.tell(userId, {
        kind: NOTIFICATION_KIND.DeletionReminder,
        key: `${NOTIFICATION_KIND.DeletionReminder}:${eraseAt.toISOString()}`
      })
    }
  }

  /** Erases an account now, before its time, as an admin may (13.11); false when it has no deletion. */
  async eraseNow(userId: string): Promise<boolean> {
    const now = this.clock.now()
    // Due from here on, so that the person cannot keep the account while it is being erased, and a pass finishes what fails
    await this.deletions.bringForward(userId, now)
    return this.erase(userId, now)
  }

  private async erase(userId: string, due: Date): Promise<boolean> {
    const deletion = await this.deletions.find(userId)
    if (deletion === null || deletion.eraseAt > due) return false
    await this.deleteIdentity(userId, deletion.refreshToken)
    const avatarKey = await this.store.avatarKeyOf(userId)
    if (avatarKey !== null) await this.files.delete(avatarKey)
    // The pictures of the bots' public profiles go with the bots, whose rows the next step deletes
    for (const key of await this.store.botImageKeysOf(userId)) await this.files.delete(key)
    // The pictures of the user's reports go with the reports, whose rows the next step deletes with the user's
    for (const key of await this.store.supportPictureKeysOf(userId)) await this.files.delete(key)
    return this.store.erase(userId, due)
  }

  /**
   * The pool's user, by the kept token. A token that is refused or does not open cannot delete it from here: it is written down by the
   * user's id and the erasure goes on. A pool that does not answer, or asks to wait, stops this account until the next pass.
   */
  private async deleteIdentity(userId: string, record: string | null): Promise<void> {
    const token = openedToken(this.identity.cipher, userId, record)
    if (token === null) {
      this.warnings.warn(
        `The pool's user of account ${userId} cannot be deleted from here: no token that opens was kept`
      )
      return
    }
    try {
      await this.identity.own.deleteIdentity((await this.identity.provider.refresh(token)).accessToken)
    } catch (error) {
      if (!(error instanceof IdentityRefused && error.reason === IDENTITY_REFUSAL.Credentials)) throw error
      this.warnings.warn(
        `The pool's user of account ${userId} cannot be deleted from here: the pool refused the kept token`
      )
    }
  }
}
