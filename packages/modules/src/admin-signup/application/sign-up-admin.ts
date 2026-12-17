import {
  ADMIN_WAITING_PAGE_SIZE,
  type SignUpSettings,
  type SignUpSwitches,
  type WaitingList
} from '@quaerentor/contracts'
import type { Sessions, SignUpGate } from '../../accounts/index.js'
import type { SignUpAdminStore } from './sign-up-admin-store.js'

/** The token of `SignUpAdmin` among the providers. */
export const SIGN_UP_ADMIN = Symbol('SignUpAdmin')

/** What a change of the waiting list refuses: the person does not wait (any more), or is not there. */
export const SIGN_UP_REFUSAL = { NotWaiting: 'not-waiting' } as const
export type SignUpRefusal = (typeof SIGN_UP_REFUSAL)[keyof typeof SIGN_UP_REFUSAL]

/**
 * The sign-up in the admin area (task 13.9): the switches and the people who wait, through the sign-up's gate (12.16) that decides who is
 * admitted at their first sign-in. Each route that calls it is guarded by its permission: `signup.manage` for the switches and the
 * removal, `waitlist.approve` for an approval.
 */
export class SignUpAdmin {
  constructor(
    private readonly gate: Pick<SignUpGate, 'switches' | 'setSwitches' | 'approve'>,
    private readonly store: SignUpAdminStore,
    private readonly sessions: Pick<Sessions, 'endAll'>
  ) {}

  async settings(): Promise<SignUpSettings> {
    const [switches, activeAccounts, waiting] = await Promise.all([
      this.gate.switches(),
      this.store.activeAccounts(),
      this.store.waitingCount()
    ])
    return { switches, activeAccounts, waiting }
  }

  /** Sets the three switches at once; the contract's schema has refused a cap that is not a whole number of 0 or more. */
  async set(switches: SignUpSwitches): Promise<SignUpSettings> {
    await this.gate.setSwitches(switches)
    return this.settings()
  }

  async waiting(): Promise<WaitingList> {
    const [people, total] = await Promise.all([this.store.waiting(ADMIN_WAITING_PAGE_SIZE), this.store.waitingCount()])
    return {
      people: people.map(({ id, email, name, createdAt }) => ({
        id,
        email,
        name,
        waitingSince: createdAt.toISOString()
      })),
      total
    }
  }

  /** Lets a person in, past the cap too, and tells them; refused for one who does not wait. */
  async approve(userId: string): Promise<WaitingList | SignUpRefusal> {
    return (await this.gate.approve(userId)) ? this.waiting() : SIGN_UP_REFUSAL.NotWaiting
  }

  /**
   * Removes a person at their request: their sessions end, and then the service's record of them is deleted. The identity provider keeps its
   * user (the service holds no key to delete it), so signing in again makes a new account, which waits or opens by the switches of that day.
   */
  async remove(userId: string): Promise<WaitingList | SignUpRefusal> {
    if (!(await this.store.isRemovable(userId))) return SIGN_UP_REFUSAL.NotWaiting
    await this.sessions.endAll(userId)
    return (await this.store.removeWaiting(userId)) ? this.waiting() : SIGN_UP_REFUSAL.NotWaiting
  }
}
