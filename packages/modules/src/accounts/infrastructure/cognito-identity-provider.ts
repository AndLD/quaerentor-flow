import { createHmac } from 'node:crypto'
import {
  CognitoIdentityProviderClient,
  CognitoIdentityProviderServiceException,
  GetTokensFromRefreshTokenCommand,
  InitiateAuthCommand,
  RevokeTokenCommand
} from '@aws-sdk/client-cognito-identity-provider'
import { z } from 'zod'
import {
  type Identification,
  IDENTITY_REFUSAL,
  type IdentityProvider,
  type IdentityRefusal,
  IdentityRefused,
  type IdentityTokens,
  IdentityUnavailable
} from '../application/identity-provider.js'
import { COGNITO_TIMEOUT_MS, type CognitoSettings, regionOf } from './cognito-settings.js'
import type { CognitoTokenVerifier } from './cognito-token-verifier.js'

/** The refusals of Cognito by the name of its exception; any other failure is an answer that never came. */
const REFUSAL_OF: ReadonlyMap<string, IdentityRefusal> = new Map([
  ['NotAuthorizedException', IDENTITY_REFUSAL.Credentials],
  ['UserNotFoundException', IDENTITY_REFUSAL.Credentials],
  ['PasswordResetRequiredException', IDENTITY_REFUSAL.Credentials],
  ['UserNotConfirmedException', IDENTITY_REFUSAL.EmailNotConfirmed],
  ['TooManyRequestsException', IDENTITY_REFUSAL.TooManyAttempts],
  ['TooManyFailedAttemptsException', IDENTITY_REFUSAL.TooManyAttempts],
  ['LimitExceededException', IDENTITY_REFUSAL.TooManyAttempts]
])

const signInResult = z.object({ AccessToken: z.string(), IdToken: z.string(), RefreshToken: z.string() })
/** A pool that does not rotate its refresh tokens gives no new one. */
const refreshResult = z.object({ AccessToken: z.string(), RefreshToken: z.string().optional() })

/** Cognito behind the `IdentityProvider` port: the calls of the pool's own client, proved by its secret, so they need no key of AWS. */
export class CognitoIdentityProvider implements IdentityProvider {
  private readonly client: CognitoIdentityProviderClient

  constructor(
    private readonly settings: CognitoSettings,
    private readonly verifier: CognitoTokenVerifier
  ) {
    this.client = new CognitoIdentityProviderClient({
      region: regionOf(settings.userPoolId),
      ...(settings.endpoint !== undefined && { endpoint: settings.endpoint }),
      requestHandler: { requestTimeout: COGNITO_TIMEOUT_MS, connectionTimeout: COGNITO_TIMEOUT_MS }
    })
  }

  signIn(email: string, password: string): Promise<Identification> {
    return this.ask(async () => {
      const answer = await this.client.send(
        new InitiateAuthCommand({
          AuthFlow: 'USER_PASSWORD_AUTH',
          ClientId: this.settings.clientId,
          AuthParameters: { USERNAME: email, PASSWORD: password, SECRET_HASH: this.secretHashOf(email) }
        })
      )
      const { AccessToken, IdToken, RefreshToken } = signInResult.parse(answer.AuthenticationResult)
      return {
        tokens: { accessToken: AccessToken, refreshToken: RefreshToken },
        person: await this.verifier.personOf(IdToken)
      }
    })
  }

  refresh(refreshToken: string): Promise<IdentityTokens> {
    return this.ask(async () => {
      const answer = await this.client.send(
        new GetTokensFromRefreshTokenCommand({ ...this.clientProof(), RefreshToken: refreshToken })
      )
      const next = refreshResult.parse(answer.AuthenticationResult)
      return { accessToken: next.AccessToken, refreshToken: next.RefreshToken ?? refreshToken }
    })
  }

  revoke(refreshToken: string): Promise<void> {
    return this.ask(async () => {
      await this.client.send(new RevokeTokenCommand({ ...this.clientProof(), Token: refreshToken }))
    })
  }

  private clientProof(): { ClientId: string; ClientSecret: string } {
    return { ClientId: this.settings.clientId, ClientSecret: this.settings.clientSecret }
  }

  /** What a call about a person proves the client with: the hash of the name they are called by and the client, keyed by its secret. */
  private secretHashOf(username: string): string {
    return createHmac('sha256', this.settings.clientSecret)
      .update(username + this.settings.clientId)
      .digest('base64')
  }

  private async ask<Answer>(call: () => Promise<Answer>): Promise<Answer> {
    try {
      return await call()
    } catch (error) {
      const refusal = error instanceof CognitoIdentityProviderServiceException ? REFUSAL_OF.get(error.name) : undefined
      throw refusal === undefined ? new IdentityUnavailable(error) : new IdentityRefused(refusal)
    }
  }
}
