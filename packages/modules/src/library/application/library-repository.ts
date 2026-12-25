import type { FeedState, LibraryKind, LibraryTags, LibraryVisibility } from '@quaerentor/contracts'
import type { LibraryEntry } from '../domain/library-entry.js'

/** An entry as it is added. */
export interface NewLibraryEntry {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
  readonly visibility: LibraryVisibility
  readonly addedBy: string | null
  readonly at: Date
}

/** An entry of a bot's set: chosen by its user, or found by its runs. */
export interface BotEntry {
  readonly entry: LibraryEntry
  readonly found: boolean
  /** The bot's user keeps its use of the entry from the public (I-197); an entry that is private itself is kept so as well. */
  readonly private: boolean
}

/** The store of the library. */
export interface LibraryRepository {
  /** Adds an entry; a public one of the same kind and address that is already there is given instead, so the library holds one. */
  add(entry: NewLibraryEntry): Promise<{ readonly entry: LibraryEntry; readonly created: boolean }>
  get(id: string): Promise<LibraryEntry | null>
  /** The entry of a kind and an address that is not private, whether it is approved, waiting for the review or rejected (task 25.6, I-201); nothing for a private one. */
  publicAt(kind: LibraryKind, address: string): Promise<LibraryEntry | null>
  /** Sets a pending entry approved or rejected; nothing when it is not pending. */
  review(id: string, verdict: LibraryVisibility, at: Date): Promise<LibraryEntry | null>
  setTags(id: string, tags: LibraryTags, at: Date): Promise<void>
  /** Makes `entryIds` the bot's set of entries, beside the outlets that its runs found. */
  useBy(botId: string, entryIds: readonly string[], at: Date): Promise<void>
  /** The bot's set of entries. */
  usesOf(botId: string): Promise<BotEntry[]>
  /** Puts one entry into the bot's set, as one that its runs found when `found`, and leaves the rest of the set as it is. */
  addUse(botId: string, entryId: string, at: Date, found?: boolean): Promise<void>
  /** Switches the mark "private" of the bot's use of an entry (I-197). */
  setUsePrivate(botId: string, entryId: string, isPrivate: boolean): Promise<void>
  /** Makes a pending entry private: nothing when it was reviewed or is private already (I-197). */
  makePrivate(id: string, at: Date): Promise<void>
  /** Takes entries from the bot's set, those its runs found too, which may find them again. */
  stopUsing(botId: string, entryIds: readonly string[]): Promise<void>
  /** Gives a copy of a bot the set of its original, with what is known of each entry. */
  copyUses(fromBotId: string, toBotId: string, at: Date): Promise<void>
  /** The entries a user added. */
  addedBy(userId: string): Promise<LibraryEntry[]>
  /** The entries that may be suggested: approved, or pending and chosen by at least `users` users; the domain's rule decides. */
  suggestible(users: number): Promise<LibraryEntry[]>
  /** The bots that read a feed of an entry, with their users: the deleted bots are not among them. */
  readersOf(entryId: string): Promise<{ readonly userId: string; readonly botId: string }[]>
  /** The feeds the check reads: every one but the rejected. */
  feeds(): Promise<LibraryEntry[]>
  saveCheck(
    id: string,
    check: { readonly feedState: FeedState; readonly failedChecks: number },
    at: Date
  ): Promise<void>
}
