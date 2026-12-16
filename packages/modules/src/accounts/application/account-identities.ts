/** What a person gives to make an account. */
export interface NewAccount {
  readonly email: string
  readonly password: string
  /** The language of the person's emails (the provider's `locale`) and of their pages. */
  readonly language: string
}

/**
 * The flows of the identity provider that make an account and mend its password, kept apart from the sessions' `IdentityProvider` (record 0005).
 * A refusal is an `IdentityRefused`. A call about a person who may not exist ends the same way for everyone, so that it reveals nothing.
 */
export interface AccountIdentities {
  /** Makes the account and sends the code that confirms its email. */
  signUp(account: NewAccount): Promise<void>
  /**
   * Gives a password to a person whom only Google signs in (task 12.17), proved by their own access token: the provider makes a user of the
   * same email with the password, its email confirmed without a code. The Google user stays beside it until the person deletes it.
   */
  addPassword(account: NewAccount, accessToken: string): Promise<void>
  confirmSignUp(email: string, code: string): Promise<void>
  /** Sends a new code of the confirmation; it ends alike for an unknown person and for one who is confirmed already. */
  resendConfirmation(email: string): Promise<void>
  /** Sends the code of a reset; it ends alike for an unknown person. */
  forgotPassword(email: string): Promise<void>
  resetPassword(email: string, code: string, password: string): Promise<void>
}
