import type { User } from '../domain/user.js'
import type { IdentifiedPerson } from './identity-provider.js'

export interface UserRepository {
  /** The user of this person, with the email the provider has now; their record is made, with the defaults, the first time they sign in. */
  ensure(person: IdentifiedPerson, at: Date): Promise<User>
}
