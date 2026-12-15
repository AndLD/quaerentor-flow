import { GOOGLE_SIGN_IN_FAILED } from '@quaerentor/contracts'

/** What the sign-in page tells a person who came from another page; the address holds this word and never a person's data. */
export const NOTICE = {
  EmailConfirmed: 'confirmed',
  PasswordChanged: 'password-changed',
  /** The API brought the person back from Google without a session (task 12.12). */
  GoogleFailed: GOOGLE_SIGN_IN_FAILED
} as const

export type Notice = (typeof NOTICE)[keyof typeof NOTICE]

export const noticeOf = (raw: string | undefined): Notice | null =>
  Object.values(NOTICE).find((known) => known === raw) ?? null
