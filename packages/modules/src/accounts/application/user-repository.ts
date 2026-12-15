import type { User } from '../domain/user.js'
import type { IdentifiedPerson } from './identity-provider.js'

/** What a user changes of their own record. */
export type UserChange = Partial<Pick<User, 'name' | 'avatarKey' | 'email' | 'language' | 'timeZone'>>

export interface UserRepository {
  /** The user of this person, with the email the provider has now; their record is made, with the defaults, the first time they sign in. */
  ensure(person: IdentifiedPerson, at: Date): Promise<User>
  /** Writes the changes to the user's record, and gives the record as it is now. */
  change(id: string, change: UserChange): Promise<User>
}
