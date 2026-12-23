import { type Clock, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { IDENTITY_REFUSAL, type IdentityRefusal } from './identity-provider.js'
import type { HashValue, RequestCounts } from './sign-up-limits.js'

/** The token of `FailedSignIns` among the providers. */
export const FAILED_SIGN_INS = Symbol('FailedSignIns')

/** The length of a window of the count: the "short time" of the specification's notice of many failed sign-ins. */
export const FAILED_SIGN_IN_WINDOW_MS = 15 * 60_000

/** How many refused sign-ins of one account, in this window and the one before it, are many. */
export const FAILED_SIGN_INS_LIMIT = 10

/**
 * The refusals that count: a wrong email or password, and the provider's own limit after too many of them. An email not yet confirmed, a
 * blocked account and a closed sign-up are not a guess at a password.
 */
const COUNTED: readonly IdentityRefusal[] = [IDENTITY_REFUSAL.Credentials, IDENTITY_REFUSAL.TooManyAttempts]

/** Whether a refusal of the identity provider is one of a guessed password. */
export const isGuessRefusal = (reason: IdentityRefusal): boolean => COUNTED.includes(reason)

/** Finds the account of an email, for the notice to name it. */
export interface AccountLookup {
  /** The id of the user whose email this is, in any case of letters; nothing for an email with no account. */
  idOfEmail(email: string): Promise<string | null>
}

/** How many accounts the admins are told of in one window, over all accounts: a script that tries many emails does not flood them. */
export const FAILED_SIGN_IN_NOTICES_PER_WINDOW = 5

/**
 * Counts the refused sign-ins of an account (I-105) and tells the admins once when they are many, until they stop: the provider limits the
 * tries itself and tells the service nothing. A count is kept by the keyed hash of the email, never the email, and no address of the network
 * is read. The notice names the account by its id; an email with no account is counted and told to no one, so that nothing here shows
 * whether an account exists.
 *
 * "Many" is `limit` refusals in a window and the one before it (15 to 30 minutes). The telling is marked in its window, and the mark moves
 * on to the window of every later refusal, so that the stretch goes on while no window passes without one; a whole window with none ends it,
 * and the next many are told anew.
 */
export class FailedSignIns {
  constructor(
    private readonly counts: Pick<RequestCounts, 'add' | 'count'>,
    private readonly hash: HashValue,
    private readonly accounts: AccountLookup,
    private readonly notifier: Pick<Notifier, 'tellAdmins'>,
    private readonly clock: Clock,
    private readonly log: { warn(message: string): void },
    private readonly limit: number = FAILED_SIGN_INS_LIMIT,
    private readonly noticesPerWindow: number = FAILED_SIGN_IN_NOTICES_PER_WINDOW
  ) {}

  /** Counts one refused sign-in of this email. It never fails, and the answer to the sign-in does not wait for it. */
  async refused(email: string): Promise<void> {
    try {
      await this.count(email.trim().toLowerCase())
    } catch (error) {
      this.log.warn(`A refused sign-in could not be counted: ${error instanceof Error ? error.name : 'unknown'}`)
    }
  }

  private async count(email: string): Promise<void> {
    const at = this.clock.now().getTime()
    const window = new Date(at - (at % FAILED_SIGN_IN_WINDOW_MS))
    const before = new Date(window.getTime() - FAILED_SIGN_IN_WINDOW_MS)
    const refusals = this.hash(`sign-in-refused:${email}`)
    const told = this.hash(`sign-in-told:${email}`)

    const now = await this.counts.add(refusals, window)
    // The stretch is told already: the mark moves on into this window
    if ((await this.counts.count(told, window)) > 0) return
    if ((await this.counts.count(told, before)) > 0) {
      await this.counts.add(told, window)
      return
    }
    if (now < this.limit && now + (await this.counts.count(refusals, before)) < this.limit) return

    // Looked up before the mark, so that a failure leaves the stretch to be told by the next refusal
    const userId = await this.accounts.idOfEmail(email)
    // The first of the refusals that come together marks and tells, and an email with no account is marked so that it is not looked up again
    if ((await this.counts.add(told, window)) !== 1 || userId === null) return
    if ((await this.counts.add(this.hash('sign-in-notices'), window)) > this.noticesPerWindow) return
    const kind = NOTIFICATION_KIND.FailedSignIns
    await this.notifier.tellAdmins({ kind, params: { name: userId }, key: `${kind}:${userId}:${window.toISOString()}` })
  }
}
