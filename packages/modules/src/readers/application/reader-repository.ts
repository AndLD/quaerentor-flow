import type { Person, Reader, ReaderOfBot } from '../domain/reader.js'
import type { ReaderLanguage } from '../domain/reader-language.js'

/** An invitation link as the store holds it. */
export interface StoredLink {
  readonly id: string
  readonly digest: string
  /** The bot whose posts come at once after Start; none for a link of the service */
  readonly botId?: string
  /** The bot's name, where the link has a bot that is not deleted */
  readonly botName?: string
  /** The bot was deleted by its user: the link lets no one in */
  readonly botDeleted: boolean
  /** The language of the bot's posts, where it is known */
  readonly botLanguage?: ReaderLanguage
  readonly language: ReaderLanguage
  readonly createdBy?: string
  /** Who made it: their name */
  readonly madeBy?: string
  /** Their email, which only an admin who may read users is shown */
  readonly madeByEmail?: string
  readonly createdAt: Date
  readonly cancelledAt?: Date
  /** How many people came by it */
  readonly came: number
}

/** A link to write: its code only sealed. */
export interface NewLink {
  readonly id: string
  readonly digest: string
  readonly sealedCode: string
  readonly botId?: string
  readonly language: ReaderLanguage
  /** The admin who makes it: the owner of the bot, where it is for one */
  readonly createdBy: string
  readonly createdAt: Date
}

/** A person's Start by a link. */
export interface Arrival {
  readonly person: Person
  readonly linkId: string
  readonly botId?: string
  /** The language of the link: the reader's own, unless the chat is joined to an account */
  readonly language: ReaderLanguage
  readonly now: Date
}

/** What came of an arrival. */
export const ARRIVAL = {
  /** A new reader */
  Came: 'came',
  /** An active reader, who may have a bot more */
  Again: 'again',
  /** A reader who had stopped is active again */
  Returned: 'returned',
  /** An admin removed them: nothing changed but that they are marked as wanting to return */
  Removed: 'removed'
} as const
export type ArrivalOutcome = (typeof ARRIVAL)[keyof typeof ARRIVAL]

export interface Admitted {
  readonly outcome: ArrivalOutcome
  readonly reader: Reader
}

/** The readers and their links, in the store. */
export interface ReaderRepository {
  /**
   * A person's Start by a link: one reader whatever the number of presses at once, a stopped one active again, a removed one kept out and marked,
   * the link's bot added to an active one. The labels are read again each time.
   */
  admit(arrival: Arrival): Promise<Admitted>
  /** A reader by Telegram's id, their labels read again, and the mark "wants to return" set when asked for a removed one; null for no reader. */
  noted(person: Person, wantsBack: boolean): Promise<Reader | null>
  /** The active readers of a bot, each with the account's language where their chat is joined to one. */
  activeOfBot(botId: string): Promise<readonly ReaderOfBot[]>
  linkByDigest(digest: string): Promise<StoredLink | null>
  linkById(id: string): Promise<StoredLink | null>
  /** The links, the newest first. */
  links(): Promise<readonly StoredLink[]>
  /** Writes a link; false when its bot is not there, was deleted, or is not the bot of `link.createdBy` (only an owner has readers). */
  addLink(link: NewLink): Promise<boolean>
  /** The sealed code of a link that is not cancelled. */
  sealedCodeOf(id: string): Promise<string | null>
  /** Cancels a link that is not cancelled yet; false when there is none or it was cancelled. */
  cancelLink(id: string, at: Date): Promise<boolean>
}
