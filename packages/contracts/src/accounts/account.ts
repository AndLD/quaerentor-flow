import { z } from 'zod'
import { emailSchema } from './fields.js'
import { LONGEST_PASSWORD } from './password.js'

// The signed-in user and their session (record 0005). The browser holds the session as a cookie that no script reads; the tokens of the
// identity provider stay in the API.

/** The cookie of the session, which the API sets and the web's server passes on. */
export const SESSION_COOKIE = 'session'

export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(LONGEST_PASSWORD)
})

/**
 * Whether a user may use the service, waits on the waiting list for an admin's approval (task 12.16), or was blocked by an admin (task 13.3);
 * a blocked user's own requests are refused, so only the admin area tells it.
 */
export const ACCOUNT_ACCESS = { Active: 'active', Waiting: 'waiting', Blocked: 'blocked' } as const

export type AccountAccess = (typeof ACCOUNT_ACCESS)[keyof typeof ACCOUNT_ACCESS]

/** A user's own record, as their pages read it. */
export const accountSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
  /** What the user is called; none until they set a name. */
  name: z.string().nullable(),
  /** A path of the service that serves the user's avatar (`/api/files/avatars/<id>.jpg`), never an address of the file storage; none without an avatar. */
  avatarUrl: z.string().nullable(),
  /** The language of the pages and of a new bot. */
  language: z.string(),
  /** The time zone of a new bot. */
  timeZone: z.string(),
  /** A waiting account has only its waiting page until an admin approves it. */
  access: z.enum(ACCOUNT_ACCESS),
  /** When the data of an account being deleted is erased; none for an account that is not (task 12.18). */
  eraseAt: z.iso.datetime().nullable(),
  /** Whether the user finished or skipped the onboarding, and the tour of the cabinet; kept here so that no other device starts them again. */
  onboardingDone: z.boolean(),
  tourDone: z.boolean(),
  createdAt: z.iso.datetime()
})

/**
 * Whether a new person may sign up now: the sign-up page shows its form or says that it is closed. `waitingList` says that a person who
 * signs up now waits for an admin's approval, by the switch of the waiting list or because the cap is reached; the landing page's button
 * follows it (task 14.1).
 */
export const signUpStatusSchema = z.object({ open: z.boolean(), waitingList: z.boolean() })

export const signedOutSchema = z.object({ signedOut: z.literal(true) })

export type SignIn = z.infer<typeof signInSchema>
export type Account = z.infer<typeof accountSchema>
export type SignedOut = z.infer<typeof signedOutSchema>
export type SignUpStatus = z.infer<typeof signUpStatusSchema>
