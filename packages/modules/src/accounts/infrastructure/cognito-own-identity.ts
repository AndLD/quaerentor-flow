import {
  ChangePasswordCommand,
  GetUserCommand,
  UpdateUserAttributesCommand,
  VerifyUserAttributeCommand
} from '@aws-sdk/client-cognito-identity-provider'
import { IDENTITY_REFUSAL } from '../application/identity-provider.js'
import type { OwnIdentity } from '../application/own-identity.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'

const EMAIL = 'email'

const LANGUAGE: Refusals = new Map(RATE_LIMITS)

const REQUEST_EMAIL: Refusals = new Map([['AliasExistsException', IDENTITY_REFUSAL.EmailTaken], ...RATE_LIMITS])

const CONFIRM_EMAIL: Refusals = new Map([
  ['CodeMismatchException', IDENTITY_REFUSAL.CodeRefused],
  ['ExpiredCodeException', IDENTITY_REFUSAL.CodeRefused],
  ['AliasExistsException', IDENTITY_REFUSAL.EmailTaken],
  ...RATE_LIMITS
])

// NotAuthorizedException is what Cognito answers to a previous password that is not the account's
const CHANGE_PASSWORD: Refusals = new Map([
  ['NotAuthorizedException', IDENTITY_REFUSAL.CurrentPasswordRefused],
  ['InvalidPasswordException', IDENTITY_REFUSAL.PasswordRefused],
  ...RATE_LIMITS
])

/** Cognito behind the `OwnIdentity` port: the calls of a signed-in person, proved by their access token. */
export class CognitoOwnIdentity implements OwnIdentity {
  private readonly calls: CognitoCalls

  constructor(settings: CognitoSettings) {
    this.calls = new CognitoCalls(settings)
  }

  setLanguage(accessToken: string, language: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new UpdateUserAttributesCommand({
          AccessToken: accessToken,
          UserAttributes: [{ Name: 'locale', Value: language }]
        })
      )
    }, LANGUAGE)
  }

  requestEmailChange(accessToken: string, email: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new UpdateUserAttributesCommand({ AccessToken: accessToken, UserAttributes: [{ Name: EMAIL, Value: email }] })
      )
    }, REQUEST_EMAIL)
  }

  confirmEmailChange(accessToken: string, code: string): Promise<string> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new VerifyUserAttributeCommand({ AccessToken: accessToken, AttributeName: EMAIL, Code: code })
      )
      // The email the pool has now is the one to keep, whatever was asked for
      const { UserAttributes } = await this.calls.client.send(new GetUserCommand({ AccessToken: accessToken }))
      const email = UserAttributes?.find(({ Name }) => Name === EMAIL)?.Value
      if (email === undefined) throw new Error('The user pool gave no email')
      return email
    }, CONFIRM_EMAIL)
  }

  changePassword(accessToken: string, currentPassword: string, newPassword: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(
        new ChangePasswordCommand({
          AccessToken: accessToken,
          PreviousPassword: currentPassword,
          ProposedPassword: newPassword
        })
      )
    }, CHANGE_PASSWORD)
  }
}
