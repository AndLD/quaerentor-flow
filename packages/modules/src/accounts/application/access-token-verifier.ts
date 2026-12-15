/** What an access token is worth now: it proves a person, it has expired, or it is no token of this service. */
export type TokenVerdict =
  { readonly state: 'valid'; readonly subject: string } | { readonly state: 'expired' } | { readonly state: 'refused' }

/**
 * Checks an access token against the identity provider's published keys: its signature, issuer, use, client and expiry (record 0005).
 * Throws an `IdentityUnavailable` when the keys cannot be read.
 */
export interface AccessTokenVerifier {
  verify(accessToken: string): Promise<TokenVerdict>
}
