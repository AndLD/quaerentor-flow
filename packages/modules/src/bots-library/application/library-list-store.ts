import type { BotLanguage, CoverColor } from '@quaerentor/contracts'

/** A public bot as the list first reads it: only what the search, the filters and the order need. */
export interface ListedBot {
  readonly id: string
  /** Its place among the promoted ones (the smaller the earlier), none when it is not promoted. */
  readonly promotedOrder: number | null
  readonly publishedAt: Date
  /** Its tags in lower case. */
  readonly tagKeys: readonly string[]
  /** The language of its newest settings, none for a bot not saved since the language was kept. */
  readonly language: BotLanguage | null
}

/** What a card is made of: the facts of a public bot and its newest settings as they are stored. */
export interface StoredCard {
  readonly id: string
  readonly name: string
  readonly configuration: unknown
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: CoverColor | null
  readonly promoted: boolean
}

/** The store of the list of the bots library; every read of it is made by the one filter of when a bot is public. */
export interface LibraryListStore {
  /** The public bots whose name or description holds the text, or that have it (or a word of it) as a tag; every public bot for no text. */
  matching(text: string): Promise<ListedBot[]>
  /** The ids of the public bots that an admin marked for the landing page, by their places, the lowest first and the newest published first among equals; at most `limit`. */
  marked(limit: number): Promise<string[]>
  /** The cards of the given bots that are public; a bot that is not public is not among them. */
  cards(botIds: readonly string[]): Promise<StoredCard[]>
  /** The moment of the newest finished real run of each bot, by `LAST_RUN_TRIGGERS` and `LAST_RUN_STATES`; a bot with none is not in the map. */
  lastRuns(botIds: readonly string[]): Promise<ReadonlyMap<string, Date>>
}
