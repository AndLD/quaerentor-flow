import type { FeedState, LibraryKind, LibraryStateFilter, LibraryTags, LibraryVisibility } from '@quaerentor/contracts'
import type { EntryWrite } from './entry-write.js'

/** An entry of the library as the review reads it: with the bots that use it and, for a feed, what the daily check knows. */
export interface ReviewedEntry {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
  readonly visibility: LibraryVisibility
  /** The user who added it, whom the review tells; none for an entry an admin or a search added. */
  readonly addedBy: string | null
  readonly tags: LibraryTags | null
  readonly feedState: FeedState | null
  readonly failedChecks: number
  readonly checkedAt: Date | null
  /** Every bot that uses it. */
  readonly bots: number
  /** The different users who chose it in a bot of theirs that is no copy of a public bot: the number the suggestion goes by (I-206). */
  readonly usersChosen: number
  readonly reviewedAt: Date | null
  readonly createdAt: Date
}

/** What an edit changes of an entry. */
export interface EntryChange {
  readonly name?: string | undefined
  /** The normalized address; a feed with a new address is read again. */
  readonly address?: string | undefined
  readonly tags?: LibraryTags | undefined
}

/** The store the review reads and changes the entries in; an entry a user keeps private is not among them. */
export interface LibraryReviewStore {
  /** The entries whose address or name has the search in it, of the kind and the state, by address, `size` of them after an entry. */
  page(
    search: string,
    kind: LibraryKind | null,
    state: LibraryStateFilter,
    after: string | null,
    size: number
  ): Promise<readonly ReviewedEntry[]>
  find(id: string): Promise<ReviewedEntry | null>
  /** Writes the state `to` only when the entry is still in the state `from` that the admin read (I-213); what it came to is told, and nothing is written otherwise. */
  setVisibility(id: string, from: LibraryVisibility, to: LibraryVisibility, at: Date): Promise<EntryWrite>
  /** Applies the change when the entry is not private; `taken` when another public entry of the kind has the address, `gone` when it is private now or not there. */
  change(id: string, change: EntryChange, at: Date): Promise<'changed' | 'taken' | 'gone'>
}
