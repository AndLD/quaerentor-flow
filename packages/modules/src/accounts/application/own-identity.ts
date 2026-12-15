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
}
