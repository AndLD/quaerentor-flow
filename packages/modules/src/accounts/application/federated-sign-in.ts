import { createHash, randomBytes } from 'node:crypto'
import type { Identification } from './identity-provider.js'
import type { OpenedSession, Sessions } from './sessions.js'

/** The token of `GoogleSignIn` among the providers. */
export const GOOGLE_SIGN_IN = Symbol('GoogleSignIn')

/** What the browser is sent to the provider with: the proofs that the answer it comes back with is the answer to this request. */
export interface AuthorizationRequest {
  /** A random word the answer must carry back, so that no other site's answer is taken. */
  readonly state: string
  /** The digest of the verifier that only the API holds (PKCE, S256). */
  readonly codeChallenge: string
}

/** A sign-in that passes through the identity provider's own pages: the user pool's, which send the person on to Google (record 0005). */
export interface FederatedSignIn {
  /** The address of the provider's page that starts the sign-in; the browser comes back to the API with a code. */
  authorizationUrlOf(request: AuthorizationRequest): string
  /** The tokens and the person of the code the browser came back with. Throws an `IdentityRefused` for a code the provider does not take. */
  exchange(code: string, codeVerifier: string): Promise<Identification>
}

/** A sign-in begun: where the browser goes, and what the API keeps until it comes back. */
export interface StartedSignIn {
  readonly url: string
  readonly state: string
  readonly codeVerifier: string
}

const RANDOM_BYTES = 32

const randomWord = (): string => randomBytes(RANDOM_BYTES).toString('base64url')

export const codeChallengeOf = (codeVerifier: string): string =>
  createHash('sha256').update(codeVerifier).digest('base64url')

/** The sign-in with Google (task 12.12): the same session as a password's, opened for the person the user pool names. */
export class GoogleSignIn {
  constructor(
    private readonly federation: FederatedSignIn | null,
    private readonly sessions: Pick<Sessions, 'open'>
  ) {}

  /** Whether this environment has a sign-in with Google; without the owner's Google client it has none. */
  get enabled(): boolean {
    return this.federation !== null
  }

  /** A new sign-in, or nothing when the environment has none. */
  start(): StartedSignIn | null {
    if (this.federation === null) return null
    const state = randomWord()
    const codeVerifier = randomWord()
    return {
      url: this.federation.authorizationUrlOf({ state, codeChallenge: codeChallengeOf(codeVerifier) }),
      state,
      codeVerifier
    }
  }

  /**
   * Opens the session of the code the browser came back with; a new user's pages are in the language of the page they began on, as Google
   * gives none. Throws an `IdentityRefused`, or an `IdentityUnavailable`.
   */
  async finish(
    code: string,
    codeVerifier: string,
    begunIn: string,
    userAgent: string | undefined
  ): Promise<OpenedSession> {
    if (this.federation === null) throw new Error('This environment has no sign-in with Google')
    const { tokens, person } = await this.federation.exchange(code, codeVerifier)
    return this.sessions.open({ tokens, person: { ...person, language: person.language ?? begunIn } }, userAgent)
  }
}
