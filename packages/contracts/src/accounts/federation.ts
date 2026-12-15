import { z } from 'zod'

// The sign-in with Google (task 12.12): Google is an identity provider of the user pool, and its sign-in passes through the pool's own
// pages and back to the API, which opens the session as it does for a password.

/** The ways of signing in besides an email and its password that this environment has; the account pages show a button for each one on. */
export const signInMethodsSchema = z.object({ google: z.boolean() })

/** What the sign-in page tells a person whom a sign-in with Google brought back without a session; the address holds this word only. */
export const GOOGLE_SIGN_IN_FAILED = 'google-failed'

export type SignInMethods = z.infer<typeof signInMethodsSchema>
