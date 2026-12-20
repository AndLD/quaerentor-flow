import { createHash, randomBytes } from 'node:crypto'
import { NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import type { User } from '../domain/user.js'
import type { FederatedIdentification, FederatedSignIn } from './federated-identity.js'
import type { IdentityProvider } from './identity-provider.js'
import type { OwnIdentity } from './own-identity.js'
import { type OpenedSession, type Sessions, SIGN_IN_WITH } from './sessions.js'
import type { UserRepository } from './user-repository.js'

/** The token of `GoogleSignIn` among the providers. */
export const GOOGLE_SIGN_IN = Symbol('GoogleSignIn')

/** A sign-in begun: where the browser goes, and what the API keeps until it comes back. */
export interface StartedSignIn {
  readonly url: string
  readonly state: string
  readonly codeVerifier: string
}

/** What came of linking Google to a signed-in account (task 12.17). */
export const LINKING = {
  Linked: 'linked',
  /** A user that Google alone signed in stood in the way and is deleted: the same sign-in again links the account. */
  Again: 'again',
  /** The Google account chosen is another person's here, or has another email. */
  OtherAccount: 'other_account'
} as const

export type Linking = (typeof LINKING)[keyof typeof LINKING]

/** What a sign-in with Google does at the provider for a person it brought back. */
export interface GoogleIdentity {
  readonly own: Pick<OwnIdentity, 'deleteIdentity'>
  readonly provider: Pick<IdentityProvider, 'revoke'>
}

const RANDOM_BYTES = 32

const randomWord = (): string => randomBytes(RANDOM_BYTES).toString('base64url')

export const codeChallengeOf = (codeVerifier: string): string =>
  createHash('sha256').update(codeVerifier).digest('base64url')

/** The sign-in with Google (task 12.12): the same session as a password's, opened for the person the user pool names. */
export class GoogleSignIn {
  constructor(
    private readonly federation: FederatedSignIn | null,
    private readonly sessions: Pick<Sessions, 'open'>,
    private readonly identity: GoogleIdentity,
    private readonly users: Pick<UserRepository, 'change' | 'holderOf' | 'isFormer'>,
    private readonly notifier: Pick<Notifier, 'tell'>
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
   * gives none. Nothing when the sign-in has to begin again: the person added a password to their account and their Google user was left
   * behind, which is deleted now, so that the same sign-in again is linked to the account. `linked` says that the provider has just
   * linked this Google account to the person's account, which the person is told. Throws an `IdentityRefused`, or an
   * `IdentityUnavailable`.
   */
  async finish(
    code: string,
    codeVerifier: string,
    begunIn: string,
    userAgent: string | undefined,
    linked = false
  ): Promise<OpenedSession | null> {
    const { tokens, person } = await this.exchange(code, codeVerifier)
    if (person.googleOnly && (await this.users.isFormer(person.subject))) {
      await this.identity.own.deleteIdentity(tokens.accessToken)
      return null
    }
    const named = { ...person, language: person.language ?? begunIn }
    const opened = await this.sessions.open({ tokens, person: named }, userAgent, SIGN_IN_WITH.Google)
    if (linked) await this.tellLinked(opened.user.id)
    return opened
  }

  /**
   * Links Google to the account of a signed-in user by the code the browser came back with: the provider links a Google account of the same
   * confirmed email by itself, so the sign-in is this user's, and Google is turned on for the account. It opens no session, and its tokens
   * end. Throws an `IdentityRefused`, or an `IdentityUnavailable`.
   */
  async link(code: string, codeVerifier: string, user: User): Promise<Linking> {
    const { tokens, person } = await this.exchange(code, codeVerifier)
    const holder = await this.users.holderOf(person.subject)
    if (holder === null && person.googleOnly) {
      // The provider links no Google account that has a user of its own
      await this.identity.own.deleteIdentity(tokens.accessToken)
      const same = person.emailConfirmed && person.email.toLowerCase() === user.email?.toLowerCase()
      return same ? LINKING.Again : LINKING.OtherAccount
    }
    await this.identity.provider.revoke(tokens.refreshToken)
    if (holder !== user.id) return LINKING.OtherAccount
    await this.users.change(user.id, { googleOff: false })
    await this.tellLinked(user.id)
    return LINKING.Linked
  }

  /**
   * When a signed-in user has signed in with their own Google account again, by the code the browser came back with (I-46); nothing for a
   * Google account that is not the one of this user. It opens no session, and its tokens end. Throws an `IdentityRefused`, or an
   * `IdentityUnavailable`.
   */
  async signedInAgainAt(code: string, codeVerifier: string, user: User): Promise<Date | null> {
    const { tokens, person, signedInAt } = await this.exchange(code, codeVerifier)
    const holder = await this.users.holderOf(person.subject)
    if (holder === null && person.googleOnly) {
      // The wrong choice made this Google user: it leaves nothing behind
      await this.identity.own.deleteIdentity(tokens.accessToken)
      return null
    }
    await this.identity.provider.revoke(tokens.refreshToken)
    if (holder !== user.id) return null
    if (signedInAt === null) throw new Error('The provider did not say when the person signed in')
    return signedInAt
  }

  private tellLinked(userId: string): Promise<void> {
    return this.notifier.tell(userId, { kind: NOTIFICATION_KIND.GoogleLinked })
  }

  private exchange(code: string, codeVerifier: string): Promise<FederatedIdentification> {
    if (this.federation === null) throw new Error('This environment has no sign-in with Google')
    return this.federation.exchange(code, codeVerifier)
  }
}
