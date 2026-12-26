import {
  type AdminLibraryEntry,
  type AdminLibraryList,
  type AdminLibrarySearch,
  ADMIN_LIBRARY_PAGE_SIZE,
  type EditLibraryEntry,
  LIBRARY_KIND,
  LIBRARY_STATE_FILTER,
  LIBRARY_VISIBILITY
} from '@quaerentor/contracts'
import { type Clock, failed, type Notifier, type Result, succeeded } from '@quaerentor/kernel'
import { isSuggested, normalizedAddress } from '../domain/library-entry.js'
import { LIBRARY_ADMIN_REFUSAL, type LibraryAdminRefusal, refusalOf } from './library-admin.js'
import { tellAuthor } from './author-notice.js'
import { ENTRY_WRITE } from './entry-write.js'
import type { LibraryReviewStore, ReviewedEntry } from './library-review-store.js'

/** The token of `LibraryReview` among the providers. */
export const LIBRARY_REVIEW = Symbol('LibraryReview')

const entryOf = (record: ReviewedEntry): AdminLibraryEntry => ({
  id: record.id,
  kind: record.kind,
  address: record.address,
  name: record.name,
  visibility: record.visibility,
  byUser: record.addedBy !== null,
  suggested: isSuggested({
    id: record.id,
    kind: record.kind,
    address: record.address,
    name: record.name,
    visibility: record.visibility,
    addedBy: record.addedBy,
    tags: record.tags,
    feedState: record.feedState,
    failedChecks: record.failedChecks,
    botsUsing: record.bots,
    usersChosen: record.usersChosen
  }),
  tags: record.tags === null ? null : { ...record.tags, topics: [...record.tags.topics] },
  feed:
    record.kind === LIBRARY_KIND.Feed && record.feedState !== null
      ? {
          state: record.feedState,
          failedChecks: record.failedChecks,
          checkedAt: record.checkedAt?.toISOString() ?? null
        }
      : null,
  bots: record.bots,
  reviewedAt: record.reviewedAt?.toISOString() ?? null,
  createdAt: record.createdAt.toISOString()
})

/**
 * The review of the library in the admin area (task 13.13; product: the library of sources): the entries by their state, tags and feeds, an
 * entry approved for the suggestions or rejected, and its name, its address and its tags edited. The user who added an entry is told of the
 * decision. Each route that calls it is guarded by its permission.
 */
export class LibraryReview {
  constructor(
    private readonly store: LibraryReviewStore,
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly clock: Clock
  ) {}

  /** A page of the entries by address, with the entry after which the next page begins when there is one. */
  async entries({
    search = '',
    kind,
    state = LIBRARY_STATE_FILTER.Any,
    after
  }: AdminLibrarySearch): Promise<AdminLibraryList> {
    const found = await this.store.page(search, kind ?? null, state, after ?? null, ADMIN_LIBRARY_PAGE_SIZE + 1)
    const page = found.slice(0, ADMIN_LIBRARY_PAGE_SIZE)
    const last = page.at(-1)
    return { entries: page.map(entryOf), next: found.length > page.length && last ? last.id : null }
  }

  /** Approves an entry for the suggestions or rejects it; the user who added it is told when the decision changes its state. */
  async decide(id: string, approved: boolean): Promise<Result<AdminLibraryEntry, LibraryAdminRefusal>> {
    const entry = await this.store.find(id)
    if (entry === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const verdict = approved ? LIBRARY_VISIBILITY.Approved : LIBRARY_VISIBILITY.Rejected
    if (entry.visibility !== verdict) {
      // Written only if the entry is still as it was read, so a mark "private" set meanwhile is never undone; told only after a write that was made
      const written = await this.store.setVisibility(id, entry.visibility, verdict, this.clock.now())
      if (written !== ENTRY_WRITE.Written) return failed(refusalOf(written))
      await tellAuthor(this.notifier, entry, approved)
    }
    return this.read(id)
  }

  /** Changes the name, the address and the tags of an entry; the address of an outlet is its domain, which the runs know it by. */
  async edit(id: string, change: EditLibraryEntry): Promise<Result<AdminLibraryEntry, LibraryAdminRefusal>> {
    const entry = await this.store.find(id)
    if (entry === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    let address: string | undefined
    if (change.address !== undefined) {
      if (entry.kind === LIBRARY_KIND.Outlet) return failed(LIBRARY_ADMIN_REFUSAL.Conflict)
      address = normalizedAddress(entry.kind, change.address)
      if (address === undefined) return failed(LIBRARY_ADMIN_REFUSAL.BadAddress)
    }
    const changed = await this.store.change(
      id,
      { name: change.name, address: address === entry.address ? undefined : address, tags: change.tags },
      this.clock.now()
    )
    if (changed === 'taken') return failed(LIBRARY_ADMIN_REFUSAL.Conflict)
    if (changed === 'gone') return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    return this.read(id)
  }

  private async read(id: string): Promise<Result<AdminLibraryEntry, LibraryAdminRefusal>> {
    const entry = await this.store.find(id)
    return entry === null ? failed(LIBRARY_ADMIN_REFUSAL.NotFound) : succeeded(entryOf(entry))
  }
}
