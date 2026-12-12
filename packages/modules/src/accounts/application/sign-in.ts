import type { Clock } from '@news-bot/kernel'
import type { User } from '../domain/user.js'
import type { Authenticator } from './authenticator.js'
import type { UserRepository } from './user-repository.js'

/** The token of `SignIn` among the providers. */
export const SIGN_IN = Symbol('SignIn')

/** The user a request's credential names, their record made at their first request; nothing for a credential of no one. */
export class SignIn {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly users: UserRepository,
    private readonly clock: Clock
  ) {}

  async userOf(credential: string | undefined): Promise<User | null> {
    const id = credential === undefined ? null : this.authenticator.userIdOf(credential)
    return id === null ? null : this.users.ensure(id, this.clock.now())
  }
}
