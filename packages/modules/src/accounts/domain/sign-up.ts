import { ACCOUNT_ACCESS, type AccountAccess } from '@quaerentor/contracts'

/** The admins' switches of the sign-up (the product's accounts, Signing up), which hold whether or not payments exist. */
export interface SignUpSwitches {
  /** Off closes the form and the waiting list alike. */
  readonly open: boolean
  /** On sends every new person to the waiting list, whatever the cap. */
  readonly waitingList: boolean
  /** The most active accounts that open by themselves, 0 or more; nothing for no cap. */
  readonly cap: number | null
}

/**
 * The switches before an admin sets any: the sign-up open to all, with no waiting list and no cap. The product closes it in the
 * development environment; until the admin area (13.9) can open it again, it stays open there too, as the owner's flow asked.
 */
export const SIGN_UP_DEFAULTS: SignUpSwitches = { open: true, waitingList: false, cap: null }

/**
 * The access of a new person's account, made at their first sign-in, or nothing when the sign-up is closed to them. `activeAccounts` is
 * the number of active accounts before this one; an admin's approval may take it past the cap.
 */
export function admissionOf(switches: SignUpSwitches, activeAccounts: number): AccountAccess | null {
  if (!switches.open) return null
  if (switches.waitingList) return ACCOUNT_ACCESS.Waiting
  if (switches.cap !== null && activeAccounts >= switches.cap) return ACCOUNT_ACCESS.Waiting
  return ACCOUNT_ACCESS.Active
}
