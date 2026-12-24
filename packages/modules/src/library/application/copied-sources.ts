import type { LibraryKind } from '@quaerentor/kernel'
import type { LibraryEntry } from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/** The token of `CopiedSources` among the providers. */
export const COPIED_SOURCES = Symbol('CopiedSources')

/** A source as the public page of a bot shows it: its kind and its address. */
export interface ShownSource {
  readonly kind: LibraryKind
  readonly address: string
}

/**
 * What a copy of a public bot (task 25.6) takes of the library: the entries that the page shows, found by their kind and address as they are shown
 * and by nothing else, so that a source the page does not show is never taken. An address that the page showed cut (a feed with a query) finds
 * no entry and is left out; no source that does not work is made of it.
 */
export class CopiedSources {
  constructor(private readonly repository: Pick<LibraryRepository, 'approvedAt' | 'addUse'>) {}

  /** The approved entries that the shown sources stand for, each once. */
  async entriesOf(shown: readonly ShownSource[]): Promise<LibraryEntry[]> {
    const found = await Promise.all(shown.map(({ kind, address }) => this.repository.approvedAt(kind, address)))
    const entries = found.filter((entry): entry is LibraryEntry => entry !== null)
    return entries.filter((entry, index) => entries.findIndex(({ id }) => id === entry.id) === index)
  }

  /** Puts the entries into the copy's set of the library, which its runs read; one that is there already is left as it is. */
  async attach(botId: string, entries: readonly LibraryEntry[], at: Date): Promise<void> {
    for (const entry of entries) await this.repository.addUse(botId, entry.id, at)
  }
}
