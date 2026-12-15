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
  createdAt: z.iso.datetime()
})

export const signedOutSchema = z.object({ signedOut: z.literal(true) })

export type SignIn = z.infer<typeof signInSchema>
export type Account = z.infer<typeof accountSchema>
export type SignedOut = z.infer<typeof signedOutSchema>
