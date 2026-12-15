import { z } from 'zod'
import type { AuthorizationRequest, FederatedSignIn } from '../application/federated-identity.js'
import {
  type Identification,
  IDENTITY_REFUSAL,
  IdentityRefused,
  IdentityUnavailable
} from '../application/identity-provider.js'
import { COGNITO_TIMEOUT_MS } from './cognito-settings.js'
import type { CognitoTokenVerifier } from './cognito-token-verifier.js'

/**
 * What a sign-in with Google asks for: who the person is and their email, and the scope without which the calls of the settings
 * (task 12.3), made with the person's access token, are refused to them.
 */
export const GOOGLE_SCOPES = ['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'] as const

/** The name of Google among the identity providers of the pool (deploy/terraform/identity). */
export const GOOGLE_PROVIDER = 'Google'

/** The path of the API that the pool sends the browser back to, under the site's address. */
export const GOOGLE_CALLBACK_PATH = '/api/session/google/callback'

export interface HostedSignInSettings {
  /** The address of the pool's own pages (its domain), such as `https://<prefix>.auth.<region>.amazoncognito.com`. */
  readonly domain: string
  /** The site's own address; the pool sends the browser back under it, to an address it was told of. */
  readonly siteUrl: string
  readonly clientId: string
  readonly clientSecret: string
}

const tokenAnswer = z.object({ access_token: z.string(), id_token: z.string(), refresh_token: z.string() })
const refusedAnswer = z.object({ error: z.string() })

/** The pool's own pages behind the `FederatedSignIn` port: the authorization code with PKCE, exchanged by the client and its secret. */
export class CognitoHostedSignIn implements FederatedSignIn {
  constructor(
    private readonly settings: HostedSignInSettings,
    private readonly verifier: Pick<CognitoTokenVerifier, 'personOf'>
  ) {}

  private get redirectUri(): string {
    return new URL(GOOGLE_CALLBACK_PATH, this.settings.siteUrl).toString()
  }

  authorizationUrlOf({ state, codeChallenge }: AuthorizationRequest): string {
    const url = new URL('/oauth2/authorize', this.settings.domain)
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.settings.clientId,
      redirect_uri: this.redirectUri,
      identity_provider: GOOGLE_PROVIDER,
      scope: GOOGLE_SCOPES.join(' '),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    }).toString()
    return url.toString()
  }

  async exchange(code: string, codeVerifier: string): Promise<Identification> {
    const { clientId, clientSecret } = this.settings
    let response: Response
    try {
      response = await fetch(new URL('/oauth2/token', this.settings.domain), {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          code,
          redirect_uri: this.redirectUri,
          code_verifier: codeVerifier
        }),
        signal: AbortSignal.timeout(COGNITO_TIMEOUT_MS)
      })
    } catch (error) {
      throw new IdentityUnavailable(error)
    }
    const body: unknown = await response.json().catch(() => null)
    // A code that is used, expired or not this verifier's is the pool's `invalid_grant`; anything else is no answer
    if (response.status === 400 && refusedAnswer.safeParse(body).data?.error === 'invalid_grant') {
      throw new IdentityRefused(IDENTITY_REFUSAL.Credentials)
    }
    const tokens = tokenAnswer.safeParse(body)
    if (!response.ok || !tokens.success)
      throw new IdentityUnavailable(`The pool's token endpoint answered ${String(response.status)}`)
    const { access_token: accessToken, id_token: idToken, refresh_token: refreshToken } = tokens.data
    return { tokens: { accessToken, refreshToken }, person: await this.verifier.personOf(idToken) }
  }
}
