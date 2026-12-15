import { createHash, randomBytes } from 'node:crypto'
import type { FederatedSignIn } from './federated-identity.js'
import type { OpenedSession, Sessions } from './sessions.js'

/** The token of `GoogleSignIn` among the providers. */
export const GOOGLE_SIGN_IN = Symbol('GoogleSignIn')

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
