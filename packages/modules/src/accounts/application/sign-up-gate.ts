import type { Clock } from '@quaerentor/kernel'
import { admissionOf, type SignUpSwitches } from '../domain/sign-up.js'
import { USER_ACCESS, type User } from '../domain/user.js'

/** The token of `SignUpGate` among the providers. */
export const SIGN_UP_GATE = Symbol('SignUpGate')

/** Where the admins' switches of the sign-up are kept. */
export interface SignUpSettings {
  /** The switches as an admin set them, or the default while none has. */
  switches(): Promise<SignUpSwitches>
  save(switches: SignUpSwitches, at: Date): Promise<void>
}

/** The accounts of the waiting list. */
export interface WaitingAccounts {
  /** Lets a waiting account in; nothing when it is not waiting (approved already, or no such account). */
  approve(id: string): Promise<User | null>
  /** The accounts that wait, the longest-waiting first. */
  waiting(): Promise<User[]>
  /** How many accounts are active: the number a cap is held against. */
  activeCount(): Promise<number>
}

/**
 * Tells a person that an admin has let them in. The service's own emails come with task 15.5; until then the approval is only logged, and
 * the person sees it at their next sign-in.
 */
export interface ApprovalNotice {
  approved(user: User): Promise<void>
}

/** A cap is a whole number of 0 or more. */
export class SwitchesRefused extends Error {
  constructor() {
    super('The cap of the sign-up is a whole number of 0 or more')
    this.name = 'SwitchesRefused'
  }
}

/**
 * The sign-up's gate (task 12.16, the product's accounts): the switches and the waiting list, for the admin area (13.9), which guards them
 * by the permissions `signup.manage` and `waitlist.approve`. The new accounts are admitted by the switches at their first sign-in.
 */
export class SignUpGate {
  constructor(
    private readonly settings: SignUpSettings,
    private readonly accounts: WaitingAccounts,
    private readonly notice: ApprovalNotice,
    private readonly clock: Clock
  ) {}

  /** Whether a new person may sign up now; the cap and the waiting list are the gate's own business. */
  async isOpen(): Promise<boolean> {
    return (await this.settings.switches()).open
  }

  /** What a visitor is told: whether they may sign up, and whether they would wait for an approval, by the waiting list or by the cap. */
  async status(): Promise<{ open: boolean; waitingList: boolean }> {
    const switches = await this.settings.switches()
    if (!switches.open) return { open: false, waitingList: false }
    const admission = admissionOf(switches, switches.cap === null ? 0 : await this.accounts.activeCount())
    return { open: true, waitingList: admission === USER_ACCESS.Waiting }
  }

  switches(): Promise<SignUpSwitches> {
    return this.settings.switches()
  }

  /** Sets the switches; throws a `SwitchesRefused` for a cap that is not a whole number of 0 or more. */
  async setSwitches(switches: SignUpSwitches): Promise<void> {
    if (switches.cap !== null && (!Number.isInteger(switches.cap) || switches.cap < 0)) throw new SwitchesRefused()
    await this.settings.save(switches, this.clock.now())
  }

  waiting(): Promise<User[]> {
    return this.accounts.waiting()
  }

  /** Lets a person of the waiting list in, past the cap too, and tells them; false when they were not waiting. */
  async approve(id: string): Promise<boolean> {
    const user = await this.accounts.approve(id)
    if (user === null) return false
    await this.notice.approved(user)
    return true
  }
}
