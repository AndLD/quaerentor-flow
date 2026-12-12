/** A user of the service, as far as the bots need one: the defaults of a new bot. */
export interface User {
  readonly id: string
  /** The language of the user's pages and of a new bot's post. */
  readonly language: string
  /** The time zone of a new bot. */
  readonly timeZone: string
  readonly createdAt: Date
}

/** What a user's record holds before they set anything (the product's accounts: Ukrainian and Kyiv first). */
export const USER_DEFAULTS = { language: 'uk', timeZone: 'Europe/Kyiv' } as const
