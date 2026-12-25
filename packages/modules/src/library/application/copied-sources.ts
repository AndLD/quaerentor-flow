import { LIBRARY_VISIBILITY, type LibraryKind } from '@quaerentor/kernel'
import { type LibraryEntry, normalizedAddress } from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/** The token of `CopiedSources` among the providers. */
export const COPIED_SOURCES = Symbol('CopiedSources')

/** A source as the public page of a bot shows it: its kind and its address, and whether the original's runs found it. */
export interface ShownSource {
  readonly kind: LibraryKind
  readonly address: string
  readonly found: boolean
}

/** An entry that a copy takes, and whether it stays one that the runs found. */
export interface CopiedEntry {
  readonly entry: LibraryEntry
  readonly found: boolean
}

/**
 * What a copy of a public bot (task 25.6, I-201) takes of the library: the entries of the sources that the page shows, found by their kind and address
 * as they are shown and by nothing else, so that a source the page does not show is never taken. The entry is the one the library holds for all, whether an
 * admin approved it, it waits for the review or it was rejected (the approval says only that it joins the library of sources); never a private one,
 * not even that of the person who copies, who may keep the same source private elsewhere. An address that the page showed cut (a feed with a query)
 * finds no entry and is left out; no source that does not work is made of it.
 */
export class CopiedSources {
  constructor(private readonly repository: Pick<LibraryRepository, 'publicAt' | 'addUse' | 'get'>) {}

  /** The entries that the shown sources stand for, each once; a site that the runs found stays so. */
  async entriesOf(shown: readonly ShownSource[]): Promise<CopiedEntry[]> {
    const found = await Promise.all(
      shown.map(async ({ kind, address, found: byRuns }) => ({
        // A feed is held by its normal form, which the page shows cut of its query: the same address with its path root, for one
        entry: await this.repository.publicAt(kind, normalizedAddress(kind, address) ?? address),
        found: byRuns
      }))
    )
    const taken = found.filter((each): each is CopiedEntry => each.entry !== null)
    return taken.filter(({ entry }, index) => taken.findIndex((other) => other.entry.id === entry.id) === index)
  }

  /** Puts the entries into the copy's set of the library, which its runs read; one that is there already is left as it is. */
  async attach(botId: string, entries: readonly CopiedEntry[], at: Date): Promise<void> {
    for (const { entry, found } of entries) {
      // The author may have made the entry private since it was read: a copy never holds a private entry
      const current = await this.repository.get(entry.id)
      if (current === null || current.visibility === LIBRARY_VISIBILITY.Private) continue
      await this.repository.addUse(botId, entry.id, at, found)
    }
  }
}
