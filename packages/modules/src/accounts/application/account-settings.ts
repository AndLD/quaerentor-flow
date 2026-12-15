import { AVATAR_CONTENT_TYPE, type UpdateAccount } from '@quaerentor/contracts'
import { randomUUID } from 'node:crypto'
import { avatarBytesOf, avatarKeyOf, avatarKeyOfName } from './avatar.js'
import type { User } from '../domain/user.js'
import { type AccessTokens, type EndedSessions, SessionEnded, type SessionEnding } from './access-tokens.js'
import type { FileStorage } from './file-storage.js'
import { IDENTITY_REFUSAL, type IdentityProvider, IdentityRefused } from './identity-provider.js'
import type { OwnIdentity } from './own-identity.js'
import type { UserRepository } from './user-repository.js'

/** The token of `AccountSettings` among the providers. */
export const ACCOUNT_SETTINGS = Symbol('AccountSettings')

/** Where a failure that changes nothing for the person is written down. */
export interface Warnings {
  warn(message: string): void
}

/** The user of a request, and the secret of its session, which the access token to act with is looked up by. */
export interface Caller {
  readonly user: User
  readonly secret: string | undefined
}

/**
 * The profile and the settings of the signed-in user: what the identity provider keeps (the email, the password, the language of the emails)
 * is changed there first and the store follows, so a failure of the provider changes nothing here; the avatar's file is kept before its key
 * is, so a key never names a file that is not there. Throws an `IdentityRefused`, an `IdentityUnavailable`, an `ImageRefused`, a
 * `FileStorageUnavailable` or a `SessionEnded`.
 */
export class AccountSettings {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: AccessTokens & Pick<SessionEnding, 'endOthers'>,
    private readonly identity: OwnIdentity,
    private readonly files: FileStorage,
    private readonly warnings: Warnings,
    private readonly passwords: Pick<IdentityProvider, 'checkPassword'>
  ) {}

  async update({ user, secret }: Caller, { name, language, timeZone }: UpdateAccount): Promise<User> {
    // The provider's own value is the one its emails follow: it is written when the language changes
    if (language !== undefined && language !== user.language) {
      await this.identity.setLanguage(await this.tokenOf(secret), language)
    }
    return this.users.change(user.id, {
      ...(name !== undefined && { name: name === '' ? null : name }),
      ...(language !== undefined && { language }),
      ...(timeZone !== undefined && { timeZone })
    })
  }

  /**
   * Sends a code to a new email once the account's password is given (task 12.17): a session left open on another's device must not be
   * enough to take the account. An account with no password (signed up with Google) has its email from Google, and is refused.
   */
  async requestEmailChange({ user, secret }: Caller, email: string, password: string): Promise<void> {
    const token = await this.tokenOf(secret)
    if (user.email === null || !(await this.passwords.checkPassword(user.email, password))) {
      throw new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused)
    }
    await this.identity.requestEmailChange(token, email)
  }

  /** The email in the store is the one the provider has after the code, which is not always the one that was asked for. */
  async confirmEmailChange({ user, secret }: Caller, code: string): Promise<User> {
    const email = await this.identity.confirmEmailChange(await this.tokenOf(secret), code)
    return this.users.change(user.id, { email })
  }

  /** Changes the password, and then ends every other session of the account, which the provider does not do (task 12.17). */
  async changePassword({ user, secret }: Caller, currentPassword: string, newPassword: string): Promise<EndedSessions> {
    await this.identity.changePassword(await this.tokenOf(secret), currentPassword, newPassword)
    return this.sessions.endOthers(secret, user.id)
  }

  /** Keeps the picture under a new key, writes the key, and then deletes the file of the avatar before; a new key each time, so a cache never shows the old one. */
  async setAvatar({ user }: Caller, image: string): Promise<User> {
    const bytes = avatarBytesOf(image)
    const key = avatarKeyOf(randomUUID())
    await this.files.put(key, bytes, AVATAR_CONTENT_TYPE)
    const changed = await this.users.change(user.id, { avatarKey: key })
    await this.discard(user.avatarKey)
    return changed
  }

  async removeAvatar({ user }: Caller): Promise<User> {
    if (user.avatarKey === null) return user
    const changed = await this.users.change(user.id, { avatarKey: null })
    await this.discard(user.avatarKey)
    return changed
  }

  /** The bytes of the avatar a name of the path stands for, or nothing when the name is no avatar's or the file is not there. */
  async avatar(name: string): Promise<Uint8Array | null> {
    const key = avatarKeyOfName(name)
    return key === null ? null : this.files.get(key)
  }

  private async tokenOf(secret: string | undefined): Promise<string> {
    const token = await this.sessions.accessTokenOf(secret)
    if (token === null) throw new SessionEnded()
    return token
  }

  /** A file that stays costs a few kilobytes; a failure to delete it must not undo what the person did. */
  private async discard(key: string | null): Promise<void> {
    if (key === null) return
    try {
      await this.files.delete(key)
    } catch (error) {
      this.warnings.warn(`An avatar that was replaced was not deleted: ${String(error)}`)
    }
  }
}
