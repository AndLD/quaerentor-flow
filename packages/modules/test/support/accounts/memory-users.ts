import type { UserChange, UserRepository } from '../../../src/accounts/application/user-repository.js'
import type { User } from '../../../src/accounts/domain/user.js'

/** The users' records in memory, with the rules of their port. */
export class MemoryUsers implements UserRepository {
  readonly rows = new Map<string, User>()

  constructor(...users: User[]) {
    for (const user of users) this.rows.set(user.id, user)
  }

  ensure(): Promise<User> {
    return Promise.reject(new Error('A test of the settings signs no one in'))
  }

  holderOf(): Promise<string | null> {
    return Promise.resolve(null)
  }

  isFormer(): Promise<boolean> {
    return Promise.resolve(false)
  }

  readonly authenticators = new Map<string, boolean>()

  recordAuthenticator(id: string, authenticator: boolean): Promise<void> {
    this.authenticators.set(id, authenticator)
    return Promise.resolve()
  }

  change(id: string, change: UserChange): Promise<User> {
    const changed = { ...(this.rows.get(id) as User), ...change }
    this.rows.set(id, changed)
    return Promise.resolve(changed)
  }
}
