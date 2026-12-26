import { LIBRARY_TASK, LIBRARY_VISIBILITY, libraryQueue, type LibraryKind } from '@quaerentor/contracts'
import { type Clock, failed, type JobQueue, type Result, succeeded } from '@quaerentor/kernel'
import {
  isSuggested,
  isUsableBy,
  isVisibleTo,
  type LibraryEntry,
  normalizedAddress,
  SUGGESTED_AFTER_USERS,
  visibilityOfAdded
} from '../domain/library-entry.js'
import type { LibraryRepository } from './library-repository.js'

/** What a user adds to the library. */
export interface AddedEntry {
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
  readonly private: boolean
}

/** Why an entry was not added or reviewed. */
export const LIBRARY_FAILURE = {
  /** The address cannot be read, or a feed's is not HTTPS. */
  BadAddress: 'bad-address',
  /** No such entry waits for a review. */
  NotFound: 'not-found'
} as const
export type LibraryFailure = (typeof LIBRARY_FAILURE)[keyof typeof LIBRARY_FAILURE]

/** The token of `Library` among the providers. */
export const LIBRARY = Symbol('Library')

/** When the runners check the feeds: once a day. */
const CHECK_SCHEDULE = { cron: '0 4 * * *', timeZone: 'UTC' }

/** When the runners look for the outlets whose feed is due a search: every hour, each outlet once a week at most. */
const FIND_FEEDS_SCHEDULE = { cron: '30 * * * *', timeZone: 'UTC' }

/**
 * The shared library of sources (product: the library of sources; Q12): a source a user adds is theirs at once and joins the library without
 * its author unless it is private; the model proposes its tags in a runner, with the key of that user; it is suggested to other bots once an
 * admin approves it or several users chose it (a bot that is a copy of a public bot is no choice, and a user who has several bots is one, I-206). The editor of a bot's sources (12.x) and the admins' review (13.13) call it.
 */
export class Library {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  async add(userId: string, added: AddedEntry): Promise<Result<LibraryEntry, LibraryFailure>> {
    const address = normalizedAddress(added.kind, added.address)
    if (address === undefined) return failed(LIBRARY_FAILURE.BadAddress)
    const { entry, created } = await this.repository.add({
      id: this.newId(),
      kind: added.kind,
      address,
      name: added.name,
      visibility: visibilityOfAdded(added.private),
      addedBy: userId,
      at: this.clock.now()
    })
    if (created) {
      await this.queue.send(
        libraryQueue,
        { task: LIBRARY_TASK.ProposeTags, entryId: entry.id, userId },
        { id: `tags-${entry.id}` }
      )
    }
    return succeeded(entry)
  }

  /** An admin's review of a pending entry; its author is told by the notifications (15.1). */
  async review(entryId: string, approved: boolean): Promise<Result<LibraryEntry, LibraryFailure>> {
    const verdict = approved ? LIBRARY_VISIBILITY.Approved : LIBRARY_VISIBILITY.Rejected
    const entry = await this.repository.review(entryId, verdict, this.clock.now())
    if (entry === null) return failed(LIBRARY_FAILURE.NotFound)
    return succeeded(entry)
  }

  /** Makes `entryIds` a bot's set, of the entries its user's bots may use. */
  async useBy(userId: string, botId: string, entryIds: readonly string[]): Promise<void> {
    const entries = await Promise.all(entryIds.map((id) => this.repository.get(id)))
    const usable = entries.filter((entry): entry is LibraryEntry => entry !== null && isUsableBy(entry, userId))
    await this.repository.useBy(
      botId,
      usable.map((entry) => entry.id),
      this.clock.now()
    )
  }

  /** The entries a user sees: their own, and the suggested ones. */
  async visibleTo(userId: string): Promise<LibraryEntry[]> {
    const [own, suggested] = await Promise.all([this.repository.addedBy(userId), this.suggested()])
    const byId = new Map([...own, ...suggested].map((entry) => [entry.id, entry]))
    return [...byId.values()].filter((entry) => isVisibleTo(entry, userId))
  }

  /** The entries suggested to every bot. */
  async suggested(): Promise<LibraryEntry[]> {
    return (await this.repository.suggestible(SUGGESTED_AFTER_USERS)).filter(isSuggested)
  }

  /** The repeated check of the feeds and search of those that are missing, which the API keeps in the queue at its start (record 0004). */
  async scheduleChecks(): Promise<void> {
    await this.queue.schedule(libraryQueue, LIBRARY_TASK.CheckFeeds, CHECK_SCHEDULE, { task: LIBRARY_TASK.CheckFeeds })
    await this.queue.schedule(libraryQueue, LIBRARY_TASK.FindFeeds, FIND_FEEDS_SCHEDULE, {
      task: LIBRARY_TASK.FindFeeds
    })
  }
}
