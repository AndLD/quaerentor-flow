/** The name of Google among the identity providers of the pool (deploy/terraform/identity). */
export const GOOGLE_PROVIDER = 'Google'

/**
 * Where the pool keeps Google's email and whether Google has verified it (the mapping of deploy/terraform/identity/google.tf). The pool writes
 * them at every sign-in with Google, to a linked account too, so they are never the account's own email (I-45): only a person whom Google
 * alone signs in is known by them.
 */
export const GOOGLE_EMAIL = 'name'
export const GOOGLE_EMAIL_VERIFIED = 'nickname'

/** Whether a user of the pool is one that only Google signs in: the pool names them `google_<id>`, and every other user by an id. */
export const isGoogleUser = (username: string): boolean =>
  username.toLowerCase().startsWith(`${GOOGLE_PROVIDER.toLowerCase()}_`)
