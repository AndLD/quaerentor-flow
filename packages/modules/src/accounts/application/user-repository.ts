import type { User } from '../domain/user.js'
import type { IdentifiedPerson } from './identity-provider.js'

/** What a user changes of their own record. */
export type UserChange = Partial<
  Pick<User, 'name' | 'avatarKey' | 'email' | 'language' | 'timeZone' | 'googleOff' | 'onboardingDone' | 'tourDone'>
>

export interface UserRepository {
  /**
   * The user of this person, with the email the provider has now; their record is made, with the defaults, the first time they sign in, active
   * or waiting by the sign-up's switches (task 12.16). Nothing for a new person while the sign-up is closed.
   *
   * A person with a password, new here, whose confirmed email is that of a record only Google signed in, is that record's user: they have just
   * added the password (task 12.17), and the record points to their new identity from then on.
   */
  ensure(person: IdentifiedPerson, at: Date): Promise<User | null>
  /** Writes the changes to the user's record, and gives the record as it is now. */
  change(id: string, change: UserChange): Promise<User>
  /** Writes whether the user has an authenticator app, as a sign-in or a change of the app has just shown (task 13.15). */
  recordAuthenticator(id: string, authenticator: boolean): Promise<void>
  /** The id of the user whose record points to this identity of the provider, or nothing. */
  holderOf(subject: string): Promise<string | null>
  /** Whether a record pointed to this identity before its user added a password: what is left of it at the provider is to be deleted. */
  isFormer(subject: string): Promise<boolean>
}
