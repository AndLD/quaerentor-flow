import { createHmac } from 'node:crypto'
import {
  CognitoIdentityProviderClient,
  CognitoIdentityProviderServiceException
} from '@aws-sdk/client-cognito-identity-provider'
import {
  IDENTITY_REFUSAL,
  type IdentityRefusal,
  IdentityRefused,
  IdentityUnavailable
} from '../application/identity-provider.js'
import { COGNITO_TIMEOUT_MS, type CognitoSettings, regionOf } from './cognito-settings.js'

/** What Cognito refuses with, by the name of its exception; a call names the ones it understands. */
export type Refusals = ReadonlyMap<string, IdentityRefusal>

/** The refusals of every call: Cognito asks the caller to wait. */
export const RATE_LIMITS: readonly (readonly [string, IdentityRefusal])[] = [
  ['TooManyRequestsException', IDENTITY_REFUSAL.TooManyAttempts],
  ['TooManyFailedAttemptsException', IDENTITY_REFUSAL.TooManyAttempts],
  ['LimitExceededException', IDENTITY_REFUSAL.TooManyAttempts]
]

/** The pool's own client and what proves it: its calls need no key of AWS. */
export class CognitoCalls {
  readonly client: CognitoIdentityProviderClient

  constructor(private readonly settings: CognitoSettings) {
    this.client = new CognitoIdentityProviderClient({
      region: regionOf(settings.userPoolId),
      ...(settings.endpoint !== undefined && { endpoint: settings.endpoint }),
      ...(settings.credentials !== undefined && { credentials: settings.credentials }),
      requestHandler: { requestTimeout: COGNITO_TIMEOUT_MS, connectionTimeout: COGNITO_TIMEOUT_MS }
    })
  }

  get clientId(): string {
    return this.settings.clientId
  }

  clientProof(): { ClientId: string; ClientSecret: string } {
    return { ClientId: this.settings.clientId, ClientSecret: this.settings.clientSecret }
  }

  /** What a call about a person proves the client with: the hash of the name they are called by and the client, keyed by its secret. */
  secretHashOf(username: string): string {
    return createHmac('sha256', this.settings.clientSecret)
      .update(username + this.settings.clientId)
      .digest('base64')
  }

  /** Runs a call; an exception it names is a refusal, any other failure is an answer that never came. */
  async ask<Answer>(call: () => Promise<Answer>, refusals: Refusals): Promise<Answer> {
    try {
      return await call()
    } catch (error) {
      throw failureOf(error, refusals)
    }
  }

  /** As `ask` for a call about a person who may not exist: the exceptions of `quiet` end it as if it had gone through, so it reveals nothing. */
  async askQuietly(call: () => Promise<unknown>, refusals: Refusals, quiet: ReadonlySet<string>): Promise<void> {
    try {
      await call()
    } catch (error) {
      if (error instanceof CognitoIdentityProviderServiceException && quiet.has(error.name)) return
      throw failureOf(error, refusals)
    }
  }
}

function failureOf(error: unknown, refusals: Refusals): IdentityRefused | IdentityUnavailable {
  // A call that read Cognito's answer itself has said no already
  if (error instanceof IdentityRefused) return error
  const refusal = error instanceof CognitoIdentityProviderServiceException ? refusals.get(error.name) : undefined
  return refusal === undefined ? new IdentityUnavailable(error) : new IdentityRefused(refusal)
}
