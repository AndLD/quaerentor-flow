/** Whether a user may use the service, waits on the waiting list for an admin's approval, or was blocked by an admin (task 13.3). */
export const USER_ACCESS = { Active: 'active', Waiting: 'waiting', Blocked: 'blocked' } as const

export type UserAccess = (typeof USER_ACCESS)[keyof typeof USER_ACCESS]

/** A user of the service: their record, made at their first sign-in, and the defaults of a new bot. */
export interface User {
  readonly id: string
  /** The address the identity provider confirmed; nothing for a record no one has signed in to yet (a move of 0.1.0). */
  readonly email: string | null
  /** What the user is called; nothing until they set a name. */
  readonly name: string | null
  /** The key of the user's avatar in the file storage (`avatars/<id>.jpg`), never an address; nothing without an avatar. */
  readonly avatarKey: string | null
  /** The language of the user's pages and of a new bot's post. */
  readonly language: string
  /** The time zone of a new bot. */
  readonly timeZone: string
  /** Active, or waiting on the waiting list for an admin's approval. */
  readonly access: UserAccess
  /** Whether the user turned Google off for the account: the service refuses its sign-in with Google (task 12.17). */
  readonly googleOff: boolean
  /** When the user's data is erased, once they have asked to delete the account; none for an account that is not being deleted (task 12.18). */
  readonly eraseAt: Date | null
  /** Whether the user finished or skipped the onboarding, so that no device starts it again (task 12.10). */
  readonly onboardingDone: boolean
  /** Whether the user finished or ended the tour of the cabinet. */
  readonly tourDone: boolean
  readonly createdAt: Date
}

/** What a user's record holds before they set anything (the product's accounts: Ukrainian and Kyiv first). */
export const USER_DEFAULTS = {
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  googleOff: false,
  onboardingDone: false,
  tourDone: false
} as const
