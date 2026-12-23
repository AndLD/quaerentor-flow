import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { SecretRefused, type Clock, type SecretCipher, type SecretPlace } from '@quaerentor/kernel'
import { deviceName, isFreshSignIn, isLastUseStale, sessionEnd } from '../domain/session.js'
import { USER_ACCESS, type User } from '../domain/user.js'
import type { AccessTokenVerifier } from './access-token-verifier.js'
import type { AccessTokens, EndedSessions, SessionEnding } from './access-tokens.js'
import type { AccountIdentities } from './account-identities.js'
import type { AdminIdentity } from './admin-identity.js'
import type { FederatedSignIn } from './federated-identity.js'
import {
  type Identification,
  IDENTITY_REFUSAL,
  type IdentityProvider,
  IdentityRefused,
  type SecondFactorChallenge,
  SecondFactorNeeded
} from './identity-provider.js'
import type { OwnIdentity } from './own-identity.js'
import type { SessionOfUser, SessionRepository, StoredSession } from './session-repository.js'
import type { UserRepository } from './user-repository.js'
import { z } from 'zod'

/** The token of `Sessions` among the providers. */
export const SESSIONS = Symbol('Sessions')

/** Opens what it sealed: the API reads the tokens of its sessions again, with a key of its own (record 0008). */
export type SessionCipher = Pick<SecretCipher, 'encrypt' | 'decrypt'>

/** The identity provider, the check of its tokens and the cipher of the sessions: made together by the API's composition root. */
export interface Identity {
  readonly provider: IdentityProvider
  /** The flows of sign-up and of the password, of the same provider. */
  readonly accounts: AccountIdentities
  /** What a signed-in person does to their own account, with their access token. */
  readonly own: OwnIdentity
  /** What an admin does to a person's account at the provider, with the key of the pool's administrator. */
  readonly admin: AdminIdentity
  readonly verifier: AccessTokenVerifier
  readonly cipher: SessionCipher
  /** The keyed hash of a network address, by a key derived from the sessions' key for this use alone (record 0013). */
  readonly hashAddress: (address: string) => string
  /** The sign-in with Google through the provider's own pages; nothing in an environment without it. */
  readonly federation: FederatedSignIn | null
}

/** What the sessions need of the identity: the flows of sign-up and of the password are not theirs. */
export type SessionIdentity = Pick<Identity, 'provider' | 'verifier' | 'cipher'>

/** A session of a user as their settings list it (task 12.17). */
export interface ActiveSession {
  readonly id: string
  readonly device: string
  readonly createdAt: Date
  readonly lastUsedAt: Date
  /** Whether it is the session of the request that asks. */
  readonly current: boolean
}

/** A session just opened: the secret its cookie holds, told once and kept only as a digest. */
export interface OpenedSession {
  readonly secret: string
  readonly expiresAt: Date
  readonly user: User
}

/** What a sign-in was made with. */
export const SIGN_IN_WITH = { Password: 'password', Google: 'google' } as const

export type SignInWith = (typeof SIGN_IN_WITH)[keyof typeof SIGN_IN_WITH]

/** A sign-in that waits for the code of the authenticator app: what the browser keeps of it, which only the API can read. */
export class SignInPending extends Error {
  constructor(readonly sealed: string) {
    super('The sign-in waits for the code of the authenticator app')
    this.name = 'SignInPending'
  }
}

const SECRET_BYTES = 32

/** The place of a waiting sign-in among the sealed values: it is in no table, and opens as nothing else. */
const CHALLENGE_PLACE: SecretPlace = { table: 'sessions', rowId: 'pending', field: 'second_factor' }

const challengeSchema = z.object({ username: z.string(), session: z.string() })

const digestOf = (secret: string): string => createHash('sha256').update(secret).digest('hex')

type TokenField = 'access_token' | 'refresh_token'

const placeOf = (sessionId: string, field: TokenField): SecretPlace => ({ table: 'sessions', rowId: sessionId, field })

/**
 * The sessions of the signed-in users (record 0005): the browser holds a random secret, the store its digest and the provider's tokens
 * encrypted. A request is let through while its session is there and the provider's access token proves its user; an expired one is
 * refreshed on the way.
 */
export class Sessions implements AccessTokens, SessionEnding {
  constructor(
    private readonly identity: SessionIdentity,
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly clock: Clock
  ) {}

  /**
   * Opens a session for an email and its password, and makes the user's record at their first one. Throws an `IdentityRefused`, or a
   * `SignInPending` when the person has an authenticator app.
   */
  async signIn(email: string, password: string, userAgent: string | undefined): Promise<OpenedSession> {
    const identification = await this.identity.provider.signIn(email, password).catch((error: unknown) => {
      if (error instanceof SecondFactorNeeded) throw new SignInPending(this.sealChallenge(error.challenge))
      throw error
    })
    return this.open(identification, userAgent)
  }

  /** Opens the session of a sign-in that waited for the code of the authenticator app. Throws an `IdentityRefused`. */
  async completeSignIn(
    sealed: string | undefined,
    code: string,
    userAgent: string | undefined
  ): Promise<OpenedSession> {
    const identification = await this.identity.provider.answerSecondFactor(this.unsealChallenge(sealed), code)
    return this.open(identification, userAgent, SIGN_IN_WITH.Password, true)
  }

  /**
   * Opens a session for a sign-in the provider proved, by a password or by Google, and makes the user's record at their first one. A
   * sign-in with Google of an account that has Google turned off is refused, and its tokens end at once.
   */
  async open(
    { tokens, person }: Identification,
    userAgent: string | undefined,
    signedInWith: SignInWith = SIGN_IN_WITH.Password,
    secondFactor = false
  ): Promise<OpenedSession> {
    const now = this.clock.now()
    const user = await this.users.ensure(person, now)
    if (user === null) throw new IdentityRefused(IDENTITY_REFUSAL.SignUpClosed)
    if (user.access === USER_ACCESS.Blocked) {
      // The tokens go no further than here, and no one else has them
      await this.identity.provider.revoke(tokens.refreshToken).catch(() => undefined)
      throw new IdentityRefused(IDENTITY_REFUSAL.AccountBlocked)
    }
    if (signedInWith === SIGN_IN_WITH.Google && user.googleOff) {
      // The refusal holds even when the provider does not answer: the tokens go no further than here, and no one else has them
      await this.identity.provider.revoke(tokens.refreshToken).catch(() => undefined)
      throw new IdentityRefused(IDENTITY_REFUSAL.GoogleUnlinked)
    }
    // A password sign-in that asked for the code shows an authenticator app, and one that did not shows none (task 13.15)
    if (signedInWith === SIGN_IN_WITH.Password) await this.users.recordAuthenticator(user.id, secondFactor)
    const id = randomUUID()
    const secret = randomBytes(SECRET_BYTES).toString('base64url')
    const expiresAt = sessionEnd(now)
    await this.sessions.open({
      id,
      secretDigest: digestOf(secret),
      userId: user.id,
      device: deviceName(userAgent),
      accessToken: this.seal(id, 'access_token', tokens.accessToken),
      refreshToken: this.seal(id, 'refresh_token', tokens.refreshToken),
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
      googleConfirmedAt: null,
      secondFactor
    })
    return { secret, expiresAt, user }
  }

  /** The user of a request's session, or no one. */
  async userOf(secret: string | undefined): Promise<User | null> {
    const found = await this.find(secret)
    if (found === null) return null
    const { session, user } = found
    const now = this.clock.now()
    if (session.expiresAt <= now || !(await this.isProven(found))) {
      await this.sessions.end(session.id)
      return null
    }
    if (isLastUseStale(session.lastUsedAt, now)) await this.sessions.touch(session.id, { lastUsedAt: now })
    return user
  }

  /**
   * Keeps in a request's session that its user has signed in with Google again at this time (I-46). Whether it is kept: an old sign-in, such
   * as one the provider's own cookie repeats, confirms nothing.
   */
  async confirm(secret: string | undefined, signedInAt: Date): Promise<boolean> {
    const found = await this.find(secret)
    if (found === null || !isFreshSignIn(signedInAt, this.clock.now())) return false
    await this.sessions.touch(found.session.id, { googleConfirmedAt: signedInAt })
    return true
  }

  /** Whether the user of a request's session has signed in with Google again in it a few minutes ago at most. */
  async isConfirmed(secret: string | undefined): Promise<boolean> {
    const confirmedAt = (await this.find(secret))?.session.googleConfirmedAt ?? null
    return confirmedAt !== null && isFreshSignIn(confirmedAt, this.clock.now())
  }

  /** Whether the request's session was opened by a sign-in that passed the challenge of the authenticator app (record 0005). */
  async hasSecondFactor(secret: string | undefined): Promise<boolean> {
    return (await this.find(secret))?.session.secondFactor ?? false
  }

  /** The access token of a request's session, which the guard has refreshed already; nothing when the session is not there or its token does not open. */
  async accessTokenOf(secret: string | undefined): Promise<string | null> {
    const found = await this.find(secret)
    return found === null ? null : this.unseal(found.session, 'access_token')
  }

  /**
   * The refresh token of a request's session, for the one use that keeps it beyond the session: a deletion's own call to the provider
   * (task 12.18). Nothing when the session is not there or its token does not open.
   */
  async refreshTokenOf(secret: string | undefined): Promise<string | null> {
    const found = await this.find(secret)
    return found === null ? null : this.unseal(found.session, 'refresh_token')
  }

  /** Ends a session here first, so that it is over even when the provider does not answer, and then its tokens at the provider. */
  async signOut(secret: string | undefined): Promise<void> {
    const found = await this.find(secret)
    if (found === null) return
    await this.sessions.end(found.session.id)
    const refreshToken = this.unseal(found.session, 'refresh_token')
    if (refreshToken !== null) await this.identity.provider.revoke(refreshToken)
  }

  /** The sessions of the request's user that have not ended, the request's own marked. */
  async list(secret: string | undefined, userId: string): Promise<ActiveSession[]> {
    const current = await this.find(secret)
    const sessions = await this.sessions.listOf(userId, this.clock.now())
    return sessions.map(({ id, device, createdAt, lastUsedAt }) => ({
      id,
      device,
      createdAt,
      lastUsedAt,
      current: id === current?.session.id
    }))
  }

  /** Ends sessions of a user here and then their tokens at the provider: those of `ids`, or every one. */
  async end(userId: string, ids?: readonly string[]): Promise<EndedSessions> {
    return this.revoked(await this.sessions.endOf(userId, ids))
  }

  /**
   * Ends every session of a user here, and revokes the tokens of each but the request's own, which stays good at the provider: its refresh
   * token is kept for the erasure of the account (task 12.18). Without `keep` the request's own is revoked too.
   */
  async endAll(userId: string, keep?: string): Promise<EndedSessions> {
    const kept = keep === undefined ? undefined : (await this.find(keep))?.session.id
    const ended = await this.sessions.endOf(userId)
    const { unrevoked } = await this.revoked(ended.filter(({ id }) => id !== kept))
    return { ended: ended.length, unrevoked }
  }

  /** Ends every session of a user but the request's own: after the password is changed (task 12.17). */
  async endOthers(secret: string | undefined, userId: string): Promise<EndedSessions> {
    const current = await this.find(secret)
    const others = (await this.sessions.listOf(userId, this.clock.now()))
      .map(({ id }) => id)
      .filter((id) => id !== current?.session.id)
    return others.length === 0 ? { ended: 0, unrevoked: 0 } : this.end(userId, others)
  }

  /** Ends every session of the account of an email: after its password is reset, whoever held them (task 12.17). */
  async endOfEmail(email: string): Promise<EndedSessions> {
    return this.revoked(await this.sessions.endOfEmail(email))
  }

  /** Revokes the refresh tokens of sessions ended here, each on its own, and counts those the provider did not take. */
  private async revoked(ended: readonly StoredSession[]): Promise<EndedSessions> {
    const outcomes = await Promise.all(
      ended.map(async (session) => {
        const refreshToken = this.unseal(session, 'refresh_token')
        if (refreshToken === null) return true
        return this.identity.provider.revoke(refreshToken).then(
          () => true,
          () => false
        )
      })
    )
    return { ended: ended.length, unrevoked: outcomes.filter((revoked) => !revoked).length }
  }

  private find(secret: string | undefined): Promise<SessionOfUser | null> {
    return secret === undefined ? Promise.resolve(null) : this.sessions.find(digestOf(secret))
  }

  /** Whether the provider's tokens still prove the session's user. */
  private async isProven({ session, subject }: SessionOfUser): Promise<boolean> {
    const accessToken = this.unseal(session, 'access_token')
    if (accessToken === null) return false
    const verdict = await this.identity.verifier.verify(accessToken)
    if (verdict.state === 'valid') return verdict.subject === subject
    return verdict.state === 'expired' && this.refresh(session, subject)
  }

  private async refresh(session: StoredSession, subject: string | null): Promise<boolean> {
    const refreshToken = this.unseal(session, 'refresh_token')
    if (refreshToken === null) return false
    try {
      const tokens = await this.identity.provider.refresh(refreshToken)
      const verdict = await this.identity.verifier.verify(tokens.accessToken)
      if (verdict.state !== 'valid' || verdict.subject !== subject) return false
      await this.sessions.touch(session.id, {
        accessToken: this.seal(session.id, 'access_token', tokens.accessToken),
        refreshToken: this.seal(session.id, 'refresh_token', tokens.refreshToken)
      })
      return true
    } catch (error) {
      // A refused refresh token is the end of the session; too many requests at once is not
      if (error instanceof IdentityRefused && error.reason === IDENTITY_REFUSAL.Credentials) return false
      throw error
    }
  }

  private sealChallenge({ username, session }: SecondFactorChallenge): string {
    return this.identity.cipher.encrypt(JSON.stringify({ username, session }), CHALLENGE_PLACE)
  }

  private unsealChallenge(sealed: string | undefined): SecondFactorChallenge {
    try {
      return challengeSchema.parse(JSON.parse(this.identity.cipher.decrypt(sealed ?? '', CHALLENGE_PLACE)))
    } catch {
      // No waiting sign-in came with the request, or one that this API did not seal
      throw new IdentityRefused(IDENTITY_REFUSAL.SignInExpired)
    }
  }

  private seal(sessionId: string, field: TokenField, value: string): string {
    return this.identity.cipher.encrypt(value, placeOf(sessionId, field))
  }

  /** A token of a session, or nothing when its record does not open: the key was changed, and the session is over. */
  private unseal(session: StoredSession, field: TokenField): string | null {
    const record = field === 'access_token' ? session.accessToken : session.refreshToken
    try {
      return this.identity.cipher.decrypt(record, placeOf(session.id, field))
    } catch (error) {
      if (error instanceof SecretRefused) return null
      throw error
    }
  }
}
