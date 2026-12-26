import type { FeedMissing, FeedState, LibraryVisibility } from '@quaerentor/contracts'
import type { OutletFeedFilter } from '@quaerentor/contracts'
import type { EntryWrite } from './entry-write.js'

/** An outlet of the library as the admin area reads it: with the bots that use it and its feed. */
export interface OutletRecord {
  readonly id: string
  readonly domain: string
  readonly visibility: LibraryVisibility
  /** The user who added it, whom the admin's switch tells; none for an outlet a run found. */
  readonly addedBy: string | null
  readonly bots: number
  readonly foundBy: number
  readonly keptRuns: number
  readonly topics: readonly string[]
  readonly feed: {
    readonly id: string
    readonly address: string
    readonly state: FeedState
    readonly checkedAt: Date | null
    readonly byHand: boolean
  } | null
  readonly missing: FeedMissing | null
  readonly searchedAt: Date | null
}

/** The store the admin area reads and changes the outlets in; an outlet a user keeps private is not among them. */
export interface LibraryAdminStore {
  /** The outlets whose domain has the search in it and whose feed is of the kind, by domain, `size` of them after a domain. */
  page(search: string, feed: OutletFeedFilter, after: string | null, size: number): Promise<readonly OutletRecord[]>
  find(id: string): Promise<OutletRecord | null>
  /** Writes the state `to` only when the outlet is still in the state `from` that the admin read (I-213); what it came to is told, and nothing is written otherwise. */
  setVisibility(id: string, from: LibraryVisibility, to: LibraryVisibility, at: Date): Promise<EntryWrite>
  /** Makes an entry of the library the outlet's feed, chosen by hand, so that no search replaces it; `false`, with nothing written, when the outlet became private meanwhile (I-213). */
  chooseFeed(id: string, feedId: string, at: Date): Promise<boolean>
  /** Takes the feed from the outlet, and no search gives it another; `false`, with nothing written, when the outlet became private meanwhile (I-213). */
  takeFeed(id: string, at: Date): Promise<boolean>
  /** The user whose bot it is; nothing for a bot that is not there. */
  ownerOf(botId: string): Promise<string | null>
}
