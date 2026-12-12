/**
 * Tells which user a request's credential belongs to, or that it belongs to none. The identity provider's session (12.1, record 0005)
 * replaces the access tokens of the environment behind this port.
 */
export interface Authenticator {
  userIdOf(credential: string): string | null
}
