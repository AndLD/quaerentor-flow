import { BOT_LANGUAGE } from '@quaerentor/contracts'
import { CognitoJwtVerifier } from 'aws-jwt-verify'
import {
  FetchError,
  JwkValidationError,
  JwksValidationError,
  JwtBaseError,
  JwtExpiredError,
  WaitPeriodNotYetEndedJwkError
} from 'aws-jwt-verify/error'
import { SimpleJwksCache } from 'aws-jwt-verify/jwk'
import { z } from 'zod'
import type { AccessTokenVerifier, TokenVerdict } from '../application/access-token-verifier.js'
import { IdentityUnavailable, type IdentifiedPerson } from '../application/identity-provider.js'
import { COGNITO_TIMEOUT_MS, type CognitoSettings, regionOf } from './cognito-settings.js'
import { isGoogleUser } from './google-user.js'

/** Failures that say nothing of the token: the pool's published keys could not be read. */
const KEYS_NOT_READ = [FetchError, JwksValidationError, JwkValidationError, WaitPeriodNotYetEndedJwkError]

const idTokenClaims = z.object({
  sub: z.string(),
  email: z.email(),
  locale: z.string().optional(),
  // A claim that Google's answer is mapped to comes as a text
  email_verified: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false),
  'cognito:username': z.string()
})

const verifierOf = (
  { userPoolId, clientId }: CognitoSettings,
  tokenUse: 'access' | 'id',
  jwksCache: SimpleJwksCache
): { verify(token: string): Promise<unknown> } =>
  CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse }, { jwksCache })

/** Checks Cognito's tokens against the pool's published keys, read once and kept: signature, issuer, `token_use`, client and expiry. */
export class CognitoTokenVerifier implements AccessTokenVerifier {
  private readonly accessTokens: { verify(token: string): Promise<unknown> }
  private readonly idTokens: { verify(token: string): Promise<unknown> }

  constructor(settings: CognitoSettings) {
    const endpoint = settings.endpoint ?? `https://cognito-idp.${regionOf(settings.userPoolId)}.amazonaws.com`
    const jwksCache = new SimpleJwksCache({
      fetcher: {
        // The address is made of the pool's issuer; a stub answers the same path at its own
        fetch: async (uri) => {
          const response = await fetch(new URL(new URL(uri).pathname, endpoint), {
            signal: AbortSignal.timeout(COGNITO_TIMEOUT_MS)
          })
          if (!response.ok) throw new FetchError(uri, `status ${String(response.status)}`)
          return response.arrayBuffer()
        }
      }
    })
    this.accessTokens = verifierOf(settings, 'access', jwksCache)
    this.idTokens = verifierOf(settings, 'id', jwksCache)
  }

  async verify(accessToken: string): Promise<TokenVerdict> {
    try {
      const { sub } = idTokenClaims.pick({ sub: true }).parse(await this.accessTokens.verify(accessToken))
      return { state: 'valid', subject: sub }
    } catch (error) {
      if (error instanceof JwtExpiredError) return { state: 'expired' }
      if (error instanceof JwtBaseError && !KEYS_NOT_READ.some((kind) => error instanceof kind)) {
        return { state: 'refused' }
      }
      throw new IdentityUnavailable(error)
    }
  }

  /** The person an id token names; throws when it is not one of this pool's client. */
  async personOf(idToken: string): Promise<IdentifiedPerson> {
    const claims = idTokenClaims.parse(await this.idTokens.verify(idToken))
    return {
      subject: claims.sub,
      email: claims.email,
      language: Object.values(BOT_LANGUAGE).find((known) => known === claims.locale) ?? null,
      emailConfirmed: claims.email_verified,
      googleOnly: isGoogleUser(claims['cognito:username'])
    }
  }
}
