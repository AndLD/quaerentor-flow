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
import type { FederatedIdentification } from '../application/federated-identity.js'
import { IdentityUnavailable, type IdentifiedPerson } from '../application/identity-provider.js'
import { COGNITO_TIMEOUT_MS, type CognitoSettings, regionOf } from './cognito-settings.js'
import { GOOGLE_EMAIL, GOOGLE_EMAIL_VERIFIED, isGoogleUser } from './google-user.js'

/** Failures that say nothing of the token: the pool's published keys could not be read. */
const KEYS_NOT_READ = [FetchError, JwksValidationError, JwkValidationError, WaitPeriodNotYetEndedJwkError]

const idTokenClaims = z.object({
  sub: z.string(),
  locale: z.string().optional(),
  'cognito:username': z.string(),
  /** When the person signed in, in seconds; a refresh does not change it. */
  auth_time: z.number().optional()
})

/** The email of an account of the pool, which is the account's own whatever Google says. */
const ownEmailClaims = z.object({ email: z.email(), email_verified: z.boolean().default(false) })

/** The email of a person whom only Google signs in, where the pool keeps what Google says of it. */
const googleEmailClaims = z
  .object({ [GOOGLE_EMAIL]: z.email(), [GOOGLE_EMAIL_VERIFIED]: z.string().optional() })
  .transform((claims) => ({
    email: claims[GOOGLE_EMAIL],
    email_verified: claims[GOOGLE_EMAIL_VERIFIED] === 'true'
  }))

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
    return (await this.signInOf(idToken)).person
  }

  /** The person an id token names, and when they signed in. */
  async signInOf(idToken: string): Promise<Pick<FederatedIdentification, 'person' | 'signedInAt'>> {
    const verified = await this.idTokens.verify(idToken)
    const claims = idTokenClaims.parse(verified)
    const googleOnly = isGoogleUser(claims['cognito:username'])
    const { email, email_verified: emailConfirmed } = (googleOnly ? googleEmailClaims : ownEmailClaims).parse(verified)
    return {
      person: {
        subject: claims.sub,
        email,
        language: Object.values(BOT_LANGUAGE).find((known) => known === claims.locale) ?? null,
        emailConfirmed,
        googleOnly
      },
      signedInAt: claims.auth_time === undefined ? null : new Date(claims.auth_time * 1000)
    }
  }
}
