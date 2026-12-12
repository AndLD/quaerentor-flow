import type { User } from '../domain/user.js'

export interface UserRepository {
  /** The user of this id; their record is made, with the defaults, the first time they are seen. */
  ensure(id: string, at: Date): Promise<User>
}
