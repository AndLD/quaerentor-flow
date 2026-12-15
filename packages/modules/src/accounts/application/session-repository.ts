import type { User } from '../domain/user.js'

/** A session as the store keeps it: the cookie by its digest, and the provider's tokens encrypted. */
export interface StoredSession {
  readonly id: string
  readonly secretDigest: string
  readonly userId: string
  readonly device: string
  /** The records of the encrypted tokens. */
  readonly accessToken: string
  readonly refreshToken: string
  readonly createdAt: Date
  readonly lastUsedAt: Date
  readonly expiresAt: Date
}

/** A session with its user, and the user's id at the identity provider. */
export interface SessionOfUser {
  readonly session: StoredSession
  readonly user: User
  readonly subject: string | null
}

export interface SessionRepository {
  /** Keeps a new session, and forgets those of the same user that have ended. */
  open(session: StoredSession): Promise<void>
  find(secretDigest: string): Promise<SessionOfUser | null>
  /** Writes the last use, and the new records of the tokens when they were refreshed; a session ended meanwhile stays ended. */
  touch(id: string, change: Partial<Pick<StoredSession, 'accessToken' | 'refreshToken' | 'lastUsedAt'>>): Promise<void>
  end(id: string): Promise<void>
  /** The sessions of a user that have not ended, the last used first. */
  listOf(userId: string, now: Date): Promise<StoredSession[]>
  /** Ends the sessions of a user, those of `ids` or, without them, every one, and gives the ones it ended. */
  endOf(userId: string, ids?: readonly string[]): Promise<StoredSession[]>
  /** Ends the sessions of the user whose record has this email, and gives the ones it ended. */
  endOfEmail(email: string): Promise<StoredSession[]>
}
