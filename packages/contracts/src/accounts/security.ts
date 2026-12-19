import { z } from 'zod'
import { confirmationCodeSchema } from './fields.js'
import { LONGEST_PASSWORD, newPasswordSchema } from './password.js'

// The security of an account (task 12.17): its sessions, its multi-factor sign-in and its ways of signing in.

/** A session of the signed-in user, as their settings list it; its secret and tokens never leave the API. */
export const activeSessionSchema = z.object({
  id: z.uuid(),
  /** The browser and the system it was opened on, as its user agent named them. */
  device: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  /** Whether it is the session of the page that asks. */
  current: z.boolean()
})

export const activeSessionsSchema = z.object({ sessions: z.array(activeSessionSchema) })

/** How the signed-in user signs in. */
export const accountSecuritySchema = z.object({
  /** Whether the account has a password; one made with Google has none until it adds one. */
  password: z.boolean(),
  /**
   * Whether this session may add a first password now: its user has signed in with the same Google account again in it, a few minutes ago at
   * most (I-46). The session alone is never enough.
   */
  passwordAllowed: z.boolean(),
  google: z.object({
    /** Whether this environment signs in with Google at all. */
    available: z.boolean(),
    linked: z.boolean()
  }),
  /** Whether a sign-in with the password asks for the code of an authenticator app too. */
  authenticator: z.boolean()
})

/** The account's password, asked before a change that the session alone must not make. */
export const passwordProofSchema = z.strictObject({ password: z.string().min(1).max(LONGEST_PASSWORD) })

/** The secret an authenticator app makes its codes of, told once, when the app is being added. */
export const authenticatorSecretSchema = z.object({ secret: z.string() })

/** The six digits an authenticator app shows: to add the app, and as the second step of a sign-in. */
export const authenticatorCodeSchema = z.strictObject({ code: confirmationCodeSchema })

/** The first password of an account made with Google. */
export const addPasswordSchema = z.strictObject({ password: newPasswordSchema })

export type AccountSecurity = z.infer<typeof accountSecuritySchema>
export type PasswordProof = z.infer<typeof passwordProofSchema>
export type AuthenticatorSecret = z.infer<typeof authenticatorSecretSchema>
export type AuthenticatorCode = z.infer<typeof authenticatorCodeSchema>
export type AddPassword = z.infer<typeof addPasswordSchema>
export type ActiveSession = z.infer<typeof activeSessionSchema>
export type ActiveSessions = z.infer<typeof activeSessionsSchema>
