import { describeError } from '@quaerentor/kernel'
import { BOT_STATE, ERASURE_DELAY_DAYS } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import {
  IDENTITY_REFUSAL,
  IdentityRefused,
  type Identity,
  type Sessions,
  tokenOf,
  type User
} from '../../accounts/index.js'
import type { Bots } from '../../bots/index.js'
import { eraseAtOf } from '../domain/erasure-time.js'
import type { DeletionRepository, StoredDeletion } from './deletion-repository.js'
import { deletionTokenPlace, openedToken, type TokenCipher } from './deletion-token.js'
import type { Warnings } from './warnings.js'

/** The token of `AccountDeletions` among the providers. */
export const ACCOUNT_DELETIONS = Symbol('AccountDeletions')

/** The user of a request, and the secret of its session. */
export interface DeletionCaller {
  readonly user: User
  readonly secret: string | undefined
}

/** What the deletion asks of the identity: whether the account has a password and whether this is it, and the revoking of a token. */
export interface DeletionIdentity {
  readonly own: Pick<Identity['own'], 'methodsOf'>
  readonly provider: Pick<Identity['provider'], 'checkPassword' | 'revoke'>
  readonly cipher: TokenCipher
}

/**
 * What the deletion asks of the subscriptions (task 17.3): each one the user holds is cancelled at the gateway at once, so that no renewal is
 * charged after; it throws when the gateway refuses, and the deletion is then not asked.
 */
export interface DeletionSubscriptions {
  endForDeletion(userId: string): Promise<void>
}

/** What the deletion asks of the sessions. */
export type DeletionSessions = Pick<Sessions, 'accessTokenOf' | 'refreshTokenOf' | 'endAll'>

/**
 * The deletion of an account, asked and cancelled (task 12.18). Asking cancels the subscriptions at once (17.3), pauses the bots, keeps the
 * deletion and ends the sessions, in this order, each step safe to do again, so that a failure in the middle leaves a state that asking again completes. Throws an
 * `IdentityRefused`, an `IdentityUnavailable` or a `SessionEnded`.
 */
export class AccountDeletions {
  constructor(
    private readonly deletions: DeletionRepository,
    private readonly bots: Pick<Bots, 'list' | 'pause'>,
    private readonly sessions: DeletionSessions,
    private readonly identity: DeletionIdentity,
    private readonly clock: Clock,
    private readonly warnings: Warnings,
    private readonly subscriptions: DeletionSubscriptions
  ) {}

  /**
   * Asks for the deletion of the caller's account and gives the time its data is erased at. An account with a password gives it; one made
   * with Google has none. The refresh token of the asking session is kept, sealed, and not revoked: the pool's user is deleted with it when
   * the time comes, since the API has no key of AWS. Every other session is revoked. Asking again changes nothing and gives the same time.
   */
  async request({ user, secret }: DeletionCaller, password: string | undefined): Promise<Date> {
    await this.proveOwner(user, secret, password)
    await this.subscriptions.endForDeletion(user.id)
    await this.pauseBots(user)
    const own = await this.sessions.refreshTokenOf(secret)
    const requestedAt = this.clock.now()
    const { deletion } = await this.deletions.request({
      userId: user.id,
      requestedAt,
      eraseAt: eraseAtOf(requestedAt, ERASURE_DELAY_DAYS),
      refreshToken: own === null ? null : this.identity.cipher.encrypt(own, deletionTokenPlace(user.id))
    })
    // A repeated request revokes this session's token too, unless it is the very token the deletion kept
    const kept = own !== null && openedToken(this.identity.cipher, user.id, deletion.refreshToken) === own
    const { unrevoked } = await this.sessions.endAll(user.id, kept ? secret : undefined)
    if (unrevoked > 0) this.warnings.warn(`The tokens of ${String(unrevoked)} ended sessions were not revoked`)
    return deletion.eraseAt
  }

  /**
   * Cancels the deletion of a user's account: the account works again, its bots stay paused. The kept token is revoked, and a failure of that
   * is only written down, since it ends by itself. False when the account had no deletion, or its time has come. An admin cancels through this
   * too (13.11).
   */
  async cancel(userId: string): Promise<boolean> {
    const removed = await this.deletions.cancel(userId, this.clock.now())
    if (removed === null) return false
    await this.revoke(removed)
    return true
  }

  /** The account's password, when it has one: a session left open on another's device must not be enough to delete the account. */
  private async proveOwner(user: User, secret: string | undefined, password: string | undefined): Promise<void> {
    if (!(await this.identity.own.methodsOf(await tokenOf(this.sessions, secret))).password) return
    if (
      user.email === null ||
      password === undefined ||
      !(await this.identity.provider.checkPassword(user.email, password))
    ) {
      throw new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused)
    }
  }

  private async pauseBots(user: User): Promise<void> {
    const owner = { id: user.id, language: user.language, timeZone: user.timeZone }
    for (const { id, state } of await this.bots.list(owner)) {
      if (state === BOT_STATE.Active) await this.bots.pause(owner, id)
    }
  }

  private async revoke({ userId, refreshToken }: StoredDeletion): Promise<void> {
    const token = openedToken(this.identity.cipher, userId, refreshToken)
    if (token === null) return
    await this.identity.provider.revoke(token).catch((error: unknown) => {
      this.warnings.warn(`The kept token of a cancelled deletion was not revoked: ${describeError(error)}`)
    })
  }
}
