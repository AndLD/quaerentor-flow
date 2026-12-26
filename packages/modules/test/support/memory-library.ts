import {
  FEED_STATE,
  type FeedState,
  type LibraryKind,
  LIBRARY_VISIBILITY,
  type LibraryTags,
  type LibraryVisibility
} from '@quaerentor/contracts'
import type { UsesChange } from '../../src/bot-versions/index.js'
import type { BotEntry, LibraryRepository, NewLibraryEntry } from '../../src/library/application/library-repository.js'
import type { LibraryEntry } from '../../src/library/domain/library-entry.js'

/** The store of the library in memory, with the rules of the repository's port. */
export class MemoryLibrary implements LibraryRepository {
  readonly entries = new Map<string, LibraryEntry>()
  readonly uses: { botId: string; entryId: string; found: boolean; private: boolean }[] = []

  add({
    id,
    kind,
    address,
    name,
    visibility,
    addedBy
  }: NewLibraryEntry): Promise<{ entry: LibraryEntry; created: boolean }> {
    const added = { id, kind, address, name, visibility, addedBy }
    const isPrivate = added.visibility === LIBRARY_VISIBILITY.Private
    const held = [...this.entries.values()].find(
      (entry) =>
        !isPrivate &&
        entry.visibility !== LIBRARY_VISIBILITY.Private &&
        entry.kind === added.kind &&
        entry.address === added.address
    )
    if (held) return Promise.resolve({ entry: this.counted(held), created: false })
    const entry = {
      ...added,
      tags: null,
      feedState: FEED_STATE.Answering,
      failedChecks: 0,
      botsUsing: 0,
      usersChosen: 0
    }
    this.entries.set(entry.id, entry)
    return Promise.resolve({ entry, created: true })
  }

  get(id: string): Promise<LibraryEntry | null> {
    const entry = this.entries.get(id)
    return Promise.resolve(entry ? this.counted(entry) : null)
  }

  publicAt(kind: LibraryKind, address: string): Promise<LibraryEntry | null> {
    const entry = [...this.entries.values()].find(
      (each) => each.kind === kind && each.address === address && each.visibility !== LIBRARY_VISIBILITY.Private
    )
    return Promise.resolve(entry ? this.counted(entry) : null)
  }

  review(id: string, verdict: LibraryVisibility): Promise<LibraryEntry | null> {
    return this.change(id, { visibility: verdict })
  }

  async setTags(id: string, tags: LibraryTags): Promise<void> {
    await this.change(id, { tags })
  }

  async saveCheck(id: string, check: { feedState: FeedState; failedChecks: number }): Promise<void> {
    await this.change(id, check)
  }

  useBy(botId: string, entryIds: readonly string[]): Promise<void> {
    const kept = this.uses.filter((use) => use.botId !== botId || use.found || entryIds.includes(use.entryId))
    const added = entryIds
      .filter((entryId) => !kept.some((use) => use.botId === botId && use.entryId === entryId))
      .map((entryId) => ({ botId, entryId, found: false, private: false }))
    this.uses.splice(0, this.uses.length, ...kept, ...added)
    return Promise.resolve()
  }

  copyUses(fromBotId: string, toBotId: string): Promise<void> {
    this.uses.push(...this.uses.filter((use) => use.botId === fromBotId).map((use) => ({ ...use, botId: toBotId })))
    return Promise.resolve()
  }

  usesOf(botId: string): Promise<BotEntry[]> {
    return Promise.resolve(
      this.uses.flatMap((use) => {
        const entry = this.entries.get(use.entryId)
        return use.botId === botId && entry
          ? [{ entry: this.counted(entry), found: use.found, private: use.private }]
          : []
      })
    )
  }

  addUse(botId: string, entryId: string, _at?: Date, found = false): Promise<void> {
    if (!this.uses.some((use) => use.botId === botId && use.entryId === entryId)) {
      this.uses.push({ botId, entryId, found, private: false })
    }
    return Promise.resolve()
  }

  /** The change of a bot's uses that goes with its version (I-207), in the order of `applyUses`. */
  async applyUses(
    botId: string,
    { add = [], setPrivate = [], makePrivate = [], remove = [] }: UsesChange
  ): Promise<void> {
    for (const { entryId, found } of add) await this.addUse(botId, entryId, undefined, found !== undefined)
    for (const { entryId, private: isPrivate } of setPrivate) {
      const use = this.uses.find((each) => each.botId === botId && each.entryId === entryId)
      if (use) use.private = isPrivate
    }
    for (const id of makePrivate) {
      if (this.entries.get(id)?.visibility === LIBRARY_VISIBILITY.Pending) {
        await this.change(id, { visibility: LIBRARY_VISIBILITY.Private })
      }
    }
    const kept = this.uses.filter((use) => use.botId !== botId || !remove.includes(use.entryId))
    this.uses.splice(0, this.uses.length, ...kept)
  }

  addedBy(userId: string): Promise<LibraryEntry[]> {
    return Promise.resolve(this.all().filter((entry) => entry.addedBy === userId))
  }

  suggestible(): Promise<LibraryEntry[]> {
    return Promise.resolve(this.all())
  }

  /** The user of each bot, for the readers of a feed; a bot not here is a deleted one. */
  readonly owners = new Map<string, string>()

  readersOf(entryId: string): Promise<{ userId: string; botId: string }[]> {
    return Promise.resolve(
      this.uses.flatMap((use) => {
        const userId = this.owners.get(use.botId)
        return use.entryId === entryId && userId !== undefined ? [{ userId, botId: use.botId }] : []
      })
    )
  }

  feeds(): Promise<LibraryEntry[]> {
    return Promise.resolve(this.all())
  }

  private all(): LibraryEntry[] {
    return [...this.entries.values()].map((entry) => this.counted(entry))
  }

  /** The bots that are copies of a public bot: their uses are not a choice of their own (I-206). A bot with no owner in `owners` is its own user. */
  readonly copies = new Set<string>()

  private counted(entry: LibraryEntry): LibraryEntry {
    const uses = this.uses.filter((use) => use.entryId === entry.id)
    return {
      ...entry,
      botsUsing: uses.length,
      usersChosen: new Set(
        uses.filter((use) => !this.copies.has(use.botId)).map((use) => this.owners.get(use.botId) ?? use.botId)
      ).size
    }
  }

  private change(id: string, changed: Partial<LibraryEntry>): Promise<LibraryEntry | null> {
    const entry = this.entries.get(id)
    if (entry) this.entries.set(id, { ...entry, ...changed })
    return this.get(id)
  }
}
