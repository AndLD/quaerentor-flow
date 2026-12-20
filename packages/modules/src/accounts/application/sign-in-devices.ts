import { type Clock, NOTIFICATION_KIND, type Notifier, SecretRefused, type SecretPlace } from '@quaerentor/kernel'
import type { User } from '../domain/user.js'
import type { SessionCipher } from './sessions.js'

/** The token of `SignInDevices` among the providers. */
export const SIGN_IN_DEVICES = Symbol('SignInDevices')

/** A sign-in of an account's first minute is of the device that made the account, and tells nothing. */
export const NEW_ACCOUNT_MS = 60_000

const placeOf = (userId: string): SecretPlace => ({ table: 'sign_in_devices', rowId: userId, field: 'mark' })

/**
 * The devices a user has signed in on, known by a mark that each keeps in its own cookie: the user's id sealed with the key of the
 * sessions, so that no one else can make it and nothing is stored here. A sign-in of a device with no mark of its user tells the user.
 */
export class SignInDevices {
  constructor(
    private readonly cipher: SessionCipher,
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly clock: Clock
  ) {}

  /** The mark to keep on the device that has just signed in; `mark` is the one it kept before, when it has one. */
  async seen(user: Pick<User, 'id' | 'createdAt'>, mark: string | undefined): Promise<string> {
    const known = mark !== undefined && this.isOf(user.id, mark)
    if (!known && this.clock.now().getTime() - user.createdAt.getTime() > NEW_ACCOUNT_MS) {
      await this.notifier.tell(user.id, { kind: NOTIFICATION_KIND.NewDeviceSignIn })
    }
    return this.cipher.encrypt(user.id, placeOf(user.id))
  }

  private isOf(userId: string, mark: string): boolean {
    try {
      return this.cipher.decrypt(mark, placeOf(userId)) === userId
    } catch (error) {
      if (error instanceof SecretRefused) return false
      throw error
    }
  }
}
