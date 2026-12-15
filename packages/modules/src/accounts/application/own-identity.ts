/** How the identity provider signs a person in. */
export interface IdentityMethods {
  readonly password: boolean
  /** Whether a Google account is linked at the provider; the service may have it turned off all the same. */
  readonly google: boolean
  /** Whether a sign-in with the password asks for the code of an authenticator app. */
  readonly authenticator: boolean
}

/**
 * What a signed-in person does to their own account at the identity provider, proved by the session's access token and not by the client's
 * secret (record 0005). A refusal is an `IdentityRefused`.
 */
export interface OwnIdentity {
  /** Writes the language of the person's emails (the provider's `locale`). */
  setLanguage(accessToken: string, language: string): Promise<void>
  /** Sends a code to a new email; the provider keeps the old one until the new one is confirmed. */
  requestEmailChange(accessToken: string, email: string): Promise<void>
  /** Confirms the new email by its code, and gives the email the provider has now. */
  confirmEmailChange(accessToken: string, code: string): Promise<string>
  changePassword(accessToken: string, currentPassword: string, newPassword: string): Promise<void>
  methodsOf(accessToken: string): Promise<IdentityMethods>
  /** The secret of a new authenticator app; nothing changes at the sign-in until its first code is confirmed. */
  startAuthenticator(accessToken: string): Promise<string>
  /** Takes the first code of the new app, and asks for one at every sign-in with the password from then on. */
  confirmAuthenticator(accessToken: string, code: string): Promise<void>
  turnOffAuthenticator(accessToken: string): Promise<void>
  /** Deletes the person's own user at the provider, for good. */
  deleteIdentity(accessToken: string): Promise<void>
}
