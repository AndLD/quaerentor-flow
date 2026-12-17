import type { Clock } from '@quaerentor/kernel'
import { SIGN_UP_DEFAULTS, type SignUpSwitches } from '../domain/sign-up.js'
import type { User } from '../domain/user.js'
import type { SignUpGate } from './sign-up-gate.js'

/** Where the switches of the sign-up are first set. */
export interface SignUpInitialiser {
  /** Sets the switches of a store that has none; false, with nothing changed, when it has some. */
  initialise(switches: SignUpSwitches, at: Date): Promise<boolean>
}

/** The accounts as an operator names them: by their email, whatever its case. */
export interface AccountsByEmail {
  findByEmail(email: string): Promise<User[]>
}

/** Why no account was let in: none has the email, or more than one does. */
export const ADMISSION_REFUSAL = { None: 'no-account', Several: 'several-accounts' } as const
export type AdmissionRefusal = (typeof ADMISSION_REFUSAL)[keyof typeof ADMISSION_REFUSAL]

export type Admission =
  | { readonly refusal: AdmissionRefusal }
  /** `approved` is false for an account that was not waiting. */
  | { readonly refusal?: undefined; readonly id: string; readonly approved: boolean }

/**
 * What the person who runs the server does at the gate of the sign-up from its command line, until the admin area has its pages (13.3, 13.9):
 * a first deployment starts with the waiting list, and a person of it is let in by their email.
 */
export class ServerAdmission {
  constructor(
    private readonly settings: SignUpInitialiser,
    private readonly accounts: AccountsByEmail,
    private readonly gate: Pick<SignUpGate, 'approve'>,
    private readonly clock: Clock
  ) {}

  /** Turns the waiting list on where nobody has set the switches yet; true when it did. */
  startWithWaitingList(): Promise<boolean> {
    return this.settings.initialise({ ...SIGN_UP_DEFAULTS, waitingList: true }, this.clock.now())
  }

  async admit(email: string): Promise<Admission> {
    const [user, ...others] = await this.accounts.findByEmail(email)
    if (user === undefined) return { refusal: ADMISSION_REFUSAL.None }
    if (others.length > 0) return { refusal: ADMISSION_REFUSAL.Several }
    return { id: user.id, approved: await this.gate.approve(user.id) }
  }
}
