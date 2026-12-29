import type { BotLanguage, SiteLanguage } from '@quaerentor/contracts'
import type { SnapshotContent } from './snapshot-content.js'

/** A public bot as the list first reads it: only what the search, the filters and the order need. */
export interface ListedBot {
  readonly id: string
  /** Its place among the promoted ones (the smaller the earlier), none when it is not promoted. */
  readonly promotedOrder: number | null
  readonly publishedAt: Date
  /** Its tags in lower case. */
  readonly tagKeys: readonly string[]
  /** The language of its snapshot's settings. */
  readonly language: BotLanguage | null
}

/** What a card is made of: the public snapshot of a bot, and its place among the promoted. The snapshot has no content when its settings cannot be read. */
export interface StoredCard {
  readonly id: string
  readonly content: SnapshotContent | null
  readonly promoted: boolean
}

/** The store of the list of the bots library; every read of it is made by the one filter of when a bot is public. */
export interface LibraryListStore {
  /** The public bots whose snapshot's name or description holds the text, or that have it (or a word of it) as a tag; every public bot for no text. */
  matching(text: string): Promise<ListedBot[]>
  /** The ids of the public bots of the landing page's list of a language, in the admin's order: the first as many as the admin set to show (I-234). */
  landing(language: SiteLanguage): Promise<string[]>
  /** The cards of the given bots that are public; a bot that is not public is not among them. */
  cards(botIds: readonly string[]): Promise<StoredCard[]>
  /** The moment of the newest finished real run of each bot made with published settings (I-199), by `LAST_RUN_TRIGGERS` and `LAST_RUN_STATES`; a bot with none is not in the map. */
  lastRuns(botIds: readonly string[]): Promise<ReadonlyMap<string, Date>>
}
