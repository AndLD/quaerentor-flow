/**
 * What an admin does to a person's account at the identity provider, which the pool takes only from the administrator of the pool, with a key
 * of AWS (task 13.11). A call that cannot be made, because no key is set or the provider does not answer, is an `IdentityUnavailable`.
 */
export interface AdminIdentity {
  /**
   * Turns off the multi-factor sign-in of the person the provider knows by this id (their subject), so that the password alone signs them in
   * and they set the authenticator app up again when they choose. False when the provider has no such person.
   */
  resetAuthenticator(subject: string): Promise<boolean>
}
