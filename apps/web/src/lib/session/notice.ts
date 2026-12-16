import { GOOGLE_NOTICE } from '@quaerentor/contracts'

/** What the sign-in page tells a person who came from another page; the address holds this word and never a person's data. */
export const NOTICE = {
  EmailConfirmed: 'confirmed',
  PasswordChanged: 'password-changed',
  /** The API brought the person back from Google without a session (task 12.12). */
  GoogleFailed: GOOGLE_NOTICE.Failed,
  /** The account has Google turned off (task 12.17). */
  GoogleUnlinked: GOOGLE_NOTICE.Unlinked,
  /** The person has asked to delete the account, and signed out (task 12.18). */
  DeletionScheduled: 'deletion-scheduled'
} as const

export type Notice = (typeof NOTICE)[keyof typeof NOTICE]

/** What the security page tells a person whom Google brought back to it: from a linking (task 12.17), or a confirmation (I-46). */
export const LINK_NOTICE = {
  Linked: GOOGLE_NOTICE.Linked,
  OtherAccount: GOOGLE_NOTICE.OtherAccount,
  Failed: GOOGLE_NOTICE.LinkFailed,
  Confirmed: GOOGLE_NOTICE.Confirmed,
  NotConfirmed: GOOGLE_NOTICE.NotConfirmed,
  ConfirmFailed: GOOGLE_NOTICE.ConfirmFailed
} as const

export type LinkNotice = (typeof LINK_NOTICE)[keyof typeof LINK_NOTICE]

export const linkNoticeOf = (raw: string | undefined): LinkNotice | null =>
  Object.values(LINK_NOTICE).find((known) => known === raw) ?? null

export const noticeOf = (raw: string | undefined): Notice | null =>
  Object.values(NOTICE).find((known) => known === raw) ?? null
