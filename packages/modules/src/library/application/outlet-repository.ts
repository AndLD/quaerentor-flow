import type { BotLanguage } from '@quaerentor/contracts'
import type { FeedMissing, LibraryVisibility } from '@quaerentor/kernel'
import type { KeptOutlet, OutletFeed } from '../domain/outlet.js'

/** An outlet of a bot's set. */
export interface BotOutlet {
  readonly entryId: string
  readonly domain: string
  readonly visibility: LibraryVisibility
  /** Whether the bot's runs found it; its user chose it otherwise. */
  readonly found: boolean
  /** The address of its feed, when it has one that is not dead. */
  readonly feedUrl: string | null
}

/** What a run says of an outlet of its bot: how often it was kept, and the language of the feed the bot wants of it, if any. */
export interface FoundOutlet extends Omit<KeptOutlet, 'domain'> {
  readonly feedLanguage: BotLanguage | null
}

/** An outlet whose feed may be searched, with the language of the bot that wants the feed first. */
export interface OutletToSearch {
  readonly entryId: string
  readonly domain: string
  readonly addedBy: string | null
  readonly feed: OutletFeed
  readonly language: BotLanguage
}

/** The store of the outlets of the library: the bots that use them, and their feeds. */
export interface OutletRepository {
  ofBot(botId: string): Promise<BotOutlet[]>
  /** Makes an outlet one that the bot's run found; one of its set already stays as it is. */
  addFound(
    botId: string,
    entryId: string,
    found: FoundOutlet,
    run: { readonly id: string; readonly at: Date }
  ): Promise<void>
  /** Writes how often an outlet of the bot was kept now. */
  updateFound(botId: string, entryId: string, found: FoundOutlet): Promise<void>
  /** The outlets whose feed some bot wants. */
  wantingFeeds(): Promise<OutletToSearch[]>
  /** One outlet whose feed an admin asked for, whether or not a bot wants it; the language is that of the bot that wants a feed of it, else the service's. */
  toSearch(entryId: string): Promise<OutletToSearch | null>
  /** Marks the search of an outlet's feed as made at `at`, unless another runner did since `before`: whether this one is to search. */
  claimSearch(entryId: string, before: Date, at: Date): Promise<boolean>
  /** Makes an entry of the library the feed of an outlet, or keeps why it has none. */
  setFeed(
    entryId: string,
    feed: { readonly feedId: string } | { readonly missing: FeedMissing },
    at: Date
  ): Promise<void>
}
