import {
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  ResendConfirmationCodeCommand,
  SignUpCommand,
  type SignUpCommandInput,
  UserLambdaValidationException
} from '@aws-sdk/client-cognito-identity-provider'
import type { AccountIdentities, NewAccount } from '../application/account-identities.js'
import { IDENTITY_REFUSAL, IdentityRefused } from '../application/identity-provider.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'

/**
 * The pre-sign-up trigger's refusal of a password for an email that a Google account holds (deploy/terraform/identity/pre-sign-up, its
 * `GOOGLE_HOLDS_THE_EMAIL`): the email has an account. Any other failure of the trigger is no answer.
 */
const HELD_BY_GOOGLE = /PreSignUp failed with error This email signs in with Google/

/** The name of a Google user's proof in what the trigger is told (deploy/terraform/identity/pre-sign-up, its `GOOGLE_PROOF`). */
const GOOGLE_PROOF = 'google_access_token'

const SIGN_UP: Refusals = new Map([
  ['UsernameExistsException', IDENTITY_REFUSAL.EmailTaken],
  ['InvalidPasswordException', IDENTITY_REFUSAL.PasswordRefused],
  ...RATE_LIMITS
])

// NotAuthorizedException is what Cognito answers to the code of an account that is confirmed already or has no such code
const CONFIRM: Refusals = new Map([
  ['CodeMismatchException', IDENTITY_REFUSAL.CodeRefused],
  ['ExpiredCodeException', IDENTITY_REFUSAL.CodeRefused],
  ['NotAuthorizedException', IDENTITY_REFUSAL.CodeRefused],
  ['UserNotFoundException', IDENTITY_REFUSAL.CodeRefused],
  ...RATE_LIMITS
])

const RESET: Refusals = new Map([
  ['CodeMismatchException', IDENTITY_REFUSAL.CodeRefused],
  // An account that waits for its code has none of a reset: it answers as one that is not there (I-183)
  ['UserNotConfirmedException', IDENTITY_REFUSAL.CodeRefused],
  ['ExpiredCodeException', IDENTITY_REFUSAL.CodeRefused],
  ['UserNotFoundException', IDENTITY_REFUSAL.CodeRefused],
  ['InvalidPasswordException', IDENTITY_REFUSAL.PasswordRefused],
  ...RATE_LIMITS
])

const RATE_LIMIT_ONLY: Refusals = new Map(RATE_LIMITS)

/** A person who is not there, or whose email is confirmed already: a call about them says nothing more than a call about anyone. */
const NO_SUCH_PERSON: ReadonlySet<string> = new Set(['UserNotFoundException', 'InvalidParameterException'])

/** Cognito behind the `AccountIdentities` port, with the same proof of the client as the sign-in. */
export class CognitoAccountIdentities implements AccountIdentities {
  private readonly calls: CognitoCalls

  constructor(settings: CognitoSettings) {
    this.calls = new CognitoCalls(settings)
  }

  signUp(account: NewAccount): Promise<void> {
    return this.make(account, {})
  }

  /** The trigger confirms the email of the new user by the access token, which it asks the pool about. */
  addPassword(account: NewAccount, accessToken: string): Promise<void> {
    return this.make(account, { ClientMetadata: { [GOOGLE_PROOF]: accessToken } })
  }

  private make(
    { email, password, language }: NewAccount,
    proof: Pick<SignUpCommandInput, 'ClientMetadata'>
  ): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client
        .send(
          new SignUpCommand({
            ClientId: this.calls.clientId,
            SecretHash: this.calls.secretHashOf(email),
            Username: email,
            Password: password,
            ...proof,
            UserAttributes: [
              { Name: 'email', Value: email },
              { Name: 'locale', Value: language }
            ]
          })
        )
        .catch((error: unknown) => {
          if (error instanceof UserLambdaValidationException && HELD_BY_GOOGLE.test(error.message)) {
            throw new IdentityRefused(IDENTITY_REFUSAL.EmailTaken)
          }
          throw error
        })
    }, SIGN_UP)
  }

  confirmSignUp(email: string, code: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new ConfirmSignUpCommand({
          ClientId: this.calls.clientId,
          SecretHash: this.calls.secretHashOf(email),
          Username: email,
          ConfirmationCode: code
        })
      )
    }, CONFIRM)
  }

  resendConfirmation(email: string): Promise<void> {
    return this.calls.askQuietly(
      () =>
        this.calls.client.send(
          new ResendConfirmationCodeCommand({
            ClientId: this.calls.clientId,
            SecretHash: this.calls.secretHashOf(email),
            Username: email
          })
        ),
      RATE_LIMIT_ONLY,
      NO_SUCH_PERSON
    )
  }

  forgotPassword(email: string): Promise<void> {
    return this.calls.askQuietly(
      () =>
        this.calls.client.send(
          new ForgotPasswordCommand({
            ClientId: this.calls.clientId,
            SecretHash: this.calls.secretHashOf(email),
            Username: email
          })
        ),
      RATE_LIMIT_ONLY,
      NO_SUCH_PERSON
    )
  }

  resetPassword(email: string, code: string, password: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new ConfirmForgotPasswordCommand({
          ClientId: this.calls.clientId,
          SecretHash: this.calls.secretHashOf(email),
          Username: email,
          ConfirmationCode: code,
          Password: password
        })
      )
    }, RESET)
  }
}
