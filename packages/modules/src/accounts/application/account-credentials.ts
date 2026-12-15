import type { AccountIdentities, NewAccount } from './account-identities.js'

/** The token of `AccountCredentials` among the providers. */
export const ACCOUNT_CREDENTIALS = Symbol('AccountCredentials')

/**
 * Making an account and mending its password (record 0005): the provider keeps the passwords, the codes and their limits, and the service
 * keeps no record of a person before their first sign-in. Throws an `IdentityRefused` or an `IdentityUnavailable`.
 */
export class AccountCredentials {
  constructor(private readonly identities: AccountIdentities) {}

  signUp(account: NewAccount): Promise<void> {
    return this.identities.signUp(account)
  }

  confirmSignUp(email: string, code: string): Promise<void> {
    return this.identities.confirmSignUp(email, code)
  }

  resendConfirmation(email: string): Promise<void> {
    return this.identities.resendConfirmation(email)
  }

  forgotPassword(email: string): Promise<void> {
    return this.identities.forgotPassword(email)
  }

  resetPassword(email: string, code: string, password: string): Promise<void> {
    return this.identities.resetPassword(email, code, password)
  }
}
