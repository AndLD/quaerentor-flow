/** A person who writes to the service's bot, as the readers need them. */
export interface WritingPerson {
  readonly telegramId: string
  readonly nickname?: string
  readonly name: string
  readonly phoneLanguage?: string
}

/**
 * The readers of a bot, as the service's bot sees them (phase 27): a person with no account who pressed Start by an invitation. The bot asks them what
 * to say, and sends it; it keeps none of their state. Absent where the service has no readers, as in the tests of the user's own joining.
 */
export interface ReaderChats {
  /** Whether a `start` parameter is an invitation's and not the one-time code of a user's own joining. */
  isInvitation(code: string): boolean
  /** The text to answer a Start by an invitation's code. */
  invited(person: WritingPerson, code: string): Promise<string>
  /** The text to answer a person who is a reader and wrote anything else (a plain Start, `/stop`, a message); null where the person is no reader. */
  wrote(person: WritingPerson, said: 'start' | 'stop' | 'other'): Promise<string | null>
  /**
   * A message of a person whose chat is joined to an account, who is also a reader: their nickname and name are read again, and a removed one who pressed Start is
   * marked as wanting to return. Nothing is said to them (the account's side answers).
   */
  touched(person: WritingPerson, pressedStart: boolean): Promise<void>
}
