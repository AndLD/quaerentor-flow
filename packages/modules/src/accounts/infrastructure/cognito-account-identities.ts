import {
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  ResendConfirmationCodeCommand,
  SignUpCommand
} from '@aws-sdk/client-cognito-identity-provider'
import type { AccountIdentities, NewAccount } from '../application/account-identities.js'
import { IDENTITY_REFUSAL } from '../application/identity-provider.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'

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

  signUp({ email, password, language }: NewAccount): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new SignUpCommand({
          ClientId: this.calls.clientId,
          SecretHash: this.calls.secretHashOf(email),
          Username: email,
          Password: password,
          UserAttributes: [
            { Name: 'email', Value: email },
            { Name: 'locale', Value: language }
          ]
        })
      )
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
