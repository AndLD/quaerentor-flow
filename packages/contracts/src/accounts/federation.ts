import { z } from 'zod'

// The sign-in with Google (task 12.12): Google is an identity provider of the user pool, and its sign-in passes through the pool's own
// pages and back to the API, which opens the session as it does for a password.

/** The ways of signing in besides an email and its password that this environment has; the account pages show a button for each one on. */
export const signInMethodsSchema = z.object({ google: z.boolean() })

/** What a page tells a person whom Google brought back, in its address: the word only, never a person's data. */
export const GOOGLE_NOTICE = {
  /** The sign-in page: no session came of it. */
  Failed: 'google-failed',
  /** The sign-in page: the account has Google turned off, so its password signs it in (task 12.17). */
  Unlinked: 'google-unlinked',
  /** The security page: Google signs the account in now. */
  Linked: 'google-linked',
  /** The security page: the Google account chosen has another email, or is another user. */
  OtherAccount: 'google-other-account',
  /** The security page: nothing came of it, and nothing changed. */
  LinkFailed: 'google-link-failed',
  /** The security page: the person has just signed in with the Google account of theirs again, and may add a password now (I-46). */
  Confirmed: 'google-confirmed',
  /** The security page: the Google account chosen is not the one that signs this account in. */
  NotConfirmed: 'google-not-confirmed',
  /** The security page: no new sign-in with Google came of it. */
  ConfirmFailed: 'google-confirm-failed'
} as const

export type GoogleNotice = (typeof GOOGLE_NOTICE)[keyof typeof GOOGLE_NOTICE]

export type SignInMethods = z.infer<typeof signInMethodsSchema>
