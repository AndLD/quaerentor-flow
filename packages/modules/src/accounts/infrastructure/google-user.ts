/** The name of Google among the identity providers of the pool (deploy/terraform/identity). */
export const GOOGLE_PROVIDER = 'Google'

/** Whether a user of the pool is one that only Google signs in: the pool names them `google_<id>`, and every other user by an id. */
export const isGoogleUser = (username: string): boolean =>
  username.toLowerCase().startsWith(`${GOOGLE_PROVIDER.toLowerCase()}_`)
