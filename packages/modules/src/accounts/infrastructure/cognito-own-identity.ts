import {
  AssociateSoftwareTokenCommand,
  ChangePasswordCommand,
  DeleteUserCommand,
  GetUserCommand,
  SetUserMFAPreferenceCommand,
  UpdateUserAttributesCommand,
  VerifySoftwareTokenCommand,
  VerifyUserAttributeCommand
} from '@aws-sdk/client-cognito-identity-provider'
import { z } from 'zod'
import { IDENTITY_REFUSAL } from '../application/identity-provider.js'
import type { IdentityMethods, OwnIdentity } from '../application/own-identity.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'
import { GOOGLE_PROVIDER, isGoogleUser } from './google-user.js'

const EMAIL = 'email'

const RATE_LIMIT_ONLY: Refusals = new Map(RATE_LIMITS)

/** The authenticator app among the second factors of the pool. */
const AUTHENTICATOR = 'SOFTWARE_TOKEN_MFA'

/** The attribute that lists the accounts of other providers linked to a user, as JSON. */
const IDENTITIES = 'identities'

const profileSchema = z.object({
  Username: z.string(),
  UserAttributes: z.array(z.object({ Name: z.string(), Value: z.string().default('') })),
  UserMFASettingList: z.array(z.string()).default([])
})

const identitiesSchema = z.array(z.object({ providerName: z.string() }))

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

const CONFIRM_AUTHENTICATOR: Refusals = new Map([
  ['EnableSoftwareTokenMFAException', IDENTITY_REFUSAL.CodeRefused],
  ['CodeMismatchException', IDENTITY_REFUSAL.CodeRefused],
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
    }, RATE_LIMIT_ONLY)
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

  methodsOf(accessToken: string): Promise<IdentityMethods> {
    return this.calls.ask(async () => {
      const profile = profileSchema.parse(
        await this.calls.client.send(new GetUserCommand({ AccessToken: accessToken }))
      )
      const linked = profile.UserAttributes.filter(({ Name }) => Name === IDENTITIES).flatMap(({ Value }) =>
        identitiesSchema.parse(JSON.parse(Value))
      )
      return {
        password: !isGoogleUser(profile.Username),
        google: linked.some(({ providerName }) => providerName === GOOGLE_PROVIDER),
        authenticator: profile.UserMFASettingList.includes(AUTHENTICATOR)
      }
    }, RATE_LIMIT_ONLY)
  }

  startAuthenticator(accessToken: string): Promise<string> {
    return this.calls.ask(async () => {
      const { SecretCode } = await this.calls.client.send(
        new AssociateSoftwareTokenCommand({ AccessToken: accessToken })
      )
      return z.string().min(1).parse(SecretCode)
    }, RATE_LIMIT_ONLY)
  }

  confirmAuthenticator(accessToken: string, code: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(new VerifySoftwareTokenCommand({ AccessToken: accessToken, UserCode: code }))
      await this.preferAuthenticator(accessToken, true)
    }, CONFIRM_AUTHENTICATOR)
  }

  turnOffAuthenticator(accessToken: string): Promise<void> {
    return this.calls.ask(() => this.preferAuthenticator(accessToken, false), RATE_LIMIT_ONLY)
  }

  deleteIdentity(accessToken: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(new DeleteUserCommand({ AccessToken: accessToken }))
    }, RATE_LIMIT_ONLY)
  }

  /** Whether the pool asks for the code of the app at a sign-in with the password; the app's secret stays either way. */
  private async preferAuthenticator(accessToken: string, on: boolean): Promise<void> {
    await this.calls.client.send(
      new SetUserMFAPreferenceCommand({
        AccessToken: accessToken,
        SoftwareTokenMfaSettings: { Enabled: on, PreferredMfa: on }
      })
    )
  }
}
