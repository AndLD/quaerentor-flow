import {
  type AdminBotSources,
  type AdminOutlet,
  type AdminOutletList,
  type AdminOutletSearch,
  ADMIN_OUTLETS_PAGE_SIZE,
  botConfigurationSchema,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_TASK,
  LIBRARY_VISIBILITY,
  libraryQueue,
  OUTLET_FEED_FILTER,
  SOURCE_KIND,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { type Clock, failed, type JobQueue, type Notifier, type Result, succeeded } from '@quaerentor/kernel'
import type { Bots, StoredBot } from '../../bots/index.js'
import { normalizedAddress } from '../domain/library-entry.js'
import type { LibraryAdminStore, OutletRecord } from './library-admin-store.js'
import { tellAuthor } from './author-notice.js'
import { ENTRY_WRITE, type EntryWrite } from './entry-write.js'
import type { LibraryRepository } from './library-repository.js'

/** The token of `LibraryAdmin` among the providers. */
export const LIBRARY_ADMIN = Symbol('LibraryAdmin')

/** Why a change of the admin was refused. */
export const LIBRARY_ADMIN_REFUSAL = {
  /** No such outlet, bot or source. */
  NotFound: 'not-found',
  /** The address is not an HTTPS one that can name a feed. */
  BadAddress: 'bad-address',
  /** The outlet's feed answers, so a search has nothing to do. */
  FeedAnswers: 'feed-answers',
  /** The bot was saved by another meanwhile, or its plan does not allow what the switch makes of it. */
  Conflict: 'conflict'
} as const
export type LibraryAdminRefusal = (typeof LIBRARY_ADMIN_REFUSAL)[keyof typeof LIBRARY_ADMIN_REFUSAL]

/** The refusal for a write that was not made (I-213): an entry that became private is not there for the admin area, any other change is a conflict. */
export const refusalOf = (written: Exclude<EntryWrite, 'written'>): LibraryAdminRefusal =>
  written === ENTRY_WRITE.Gone ? LIBRARY_ADMIN_REFUSAL.NotFound : LIBRARY_ADMIN_REFUSAL.Conflict

const outletOf = (record: OutletRecord): AdminOutlet => ({
  id: record.id,
  domain: record.domain,
  on: record.visibility !== LIBRARY_VISIBILITY.Rejected,
  bots: record.bots,
  foundBy: record.foundBy,
  keptRuns: record.keptRuns,
  topics: [...record.topics],
  feed:
    record.feed === null
      ? null
      : {
          id: record.feed.id,
          address: record.feed.address,
          state: record.feed.state,
          checked: record.feed.checkedAt !== null,
          byHand: record.feed.byHand
        },
  missing: record.missing,
  searchedAt: record.searchedAt?.toISOString() ?? null
})

const sourcesOf = (bot: StoredBot): AdminBotSources => ({
  sources: bot.configuration.sources.sources.map((source) => ({
    id: source.id,
    kind: source.kind,
    enabled: source.enabled,
    feeds: source.kind === SOURCE_KIND.Rss ? source.feeds.length : 0
  }))
})

/**
 * What the admin area does with the search (task 13.6; product: administration): a bot's sources switched on and off, as a new version of its
 * settings kept in its owner's name, and the outlets of the library, each switched off or on, and its feed chosen, taken away or searched. A
 * feed is read over the network by a runner alone, so a search is queued, and a chosen feed is read by the daily check. Each route that calls
 * it is guarded by its permission.
 */
export class LibraryAdmin {
  constructor(
    private readonly store: LibraryAdminStore,
    private readonly library: Pick<LibraryRepository, 'add'>,
    private readonly bots: Pick<Bots, 'read' | 'update'>,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly notifier: Pick<Notifier, 'tell'>
  ) {}

  /** A page of the outlets by domain, with the domain after which the next page begins when there is one. */
  async outlets({ search = '', feed = OUTLET_FEED_FILTER.Any, after }: AdminOutletSearch): Promise<AdminOutletList> {
    const found = await this.store.page(search, feed, after ?? null, ADMIN_OUTLETS_PAGE_SIZE + 1)
    const page = found.slice(0, ADMIN_OUTLETS_PAGE_SIZE)
    const last = page.at(-1)
    return { outlets: page.map(outletOf), next: found.length > page.length && last ? last.domain : null }
  }

  /** Switches an outlet: off is a rejected one, which no run uses and none adds again; on is a pending one again, which the review of the library (13.13) may approve; the user who added it is told when it goes off. */
  async switchOutlet(id: string, on: boolean): Promise<Result<AdminOutlet, LibraryAdminRefusal>> {
    const outlet = await this.store.find(id)
    if (outlet === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if ((outlet.visibility !== LIBRARY_VISIBILITY.Rejected) !== on) {
      // Written only if the outlet is still as it was read, so a mark "private" set meanwhile is never undone (I-213)
      const written = await this.store.setVisibility(
        id,
        outlet.visibility,
        on ? LIBRARY_VISIBILITY.Pending : LIBRARY_VISIBILITY.Rejected,
        this.clock.now()
      )
      if (written !== ENTRY_WRITE.Written) return failed(refusalOf(written))
      // The user who added an outlet is told when it is switched off, as when the review rejects it, and only after the write that was made; on again is no verdict, it waits for the review
      if (!on) await tellAuthor(this.notifier, { addedBy: outlet.addedBy, name: outlet.domain }, false)
    }
    return this.read(id)
  }

  /** Gives an outlet the feed at an address: an entry of the library, the one that is there already or a new pending one with no author, as a search makes it, which the review of the library may approve. */
  async chooseFeed(id: string, address: string): Promise<Result<AdminOutlet, LibraryAdminRefusal>> {
    const outlet = await this.store.find(id)
    if (outlet === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const normalized = normalizedAddress(LIBRARY_KIND.Feed, address)
    if (normalized === undefined) return failed(LIBRARY_ADMIN_REFUSAL.BadAddress)
    const at = this.clock.now()
    const { entry } = await this.library.add({
      id: this.newId(),
      kind: LIBRARY_KIND.Feed,
      address: normalized,
      name: outlet.domain,
      visibility: LIBRARY_VISIBILITY.Pending,
      addedBy: null,
      at
    })
    if (!(await this.store.chooseFeed(id, entry.id, at))) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    return this.read(id)
  }

  /** Takes the feed from an outlet; the entry of the library stays, and so do the bots that read it. */
  async removeFeed(id: string): Promise<Result<AdminOutlet, LibraryAdminRefusal>> {
    if ((await this.store.find(id)) === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (!(await this.store.takeFeed(id, this.clock.now()))) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    return this.read(id)
  }

  /** Queues the search of the outlet's feed, which a runner makes out of its week; an outlet whose feed answers has nothing to search. */
  async searchFeed(id: string): Promise<Result<true, LibraryAdminRefusal>> {
    const outlet = await this.store.find(id)
    if (outlet === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (outlet.feed !== null && outlet.feed.state !== FEED_STATE.Dead) return failed(LIBRARY_ADMIN_REFUSAL.FeedAnswers)
    await this.queue.send(libraryQueue, { task: LIBRARY_TASK.FindFeeds, entryId: id }, { id: `feed-search-${id}` })
    return succeeded(true)
  }

  /** The sources of a bot's search. */
  async sourcesOf(botId: string): Promise<Result<AdminBotSources, LibraryAdminRefusal>> {
    const found = await this.botOf(botId)
    return found.ok ? succeeded(sourcesOf(found.value.bot)) : found
  }

  /** Switches one source of a bot on or off, as the bot's owner would: a new version of its settings, which a run reads at once. */
  async switchSource(
    botId: string,
    sourceId: string,
    enabled: boolean
  ): Promise<Result<AdminBotSources, LibraryAdminRefusal>> {
    const found = await this.botOf(botId)
    if (!found.ok) return found
    const { owner, bot } = found.value
    const source = bot.configuration.sources.sources.find(({ id }) => id === sourceId)
    if (source === undefined) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (source.enabled === enabled) return succeeded(sourcesOf(bot))
    const configuration = {
      ...bot.configuration,
      sources: {
        ...bot.configuration.sources,
        sources: bot.configuration.sources.sources.map((each) => (each === source ? { ...each, enabled } : each))
      }
    }
    if (!botConfigurationSchema.safeParse(configuration).success) return failed(LIBRARY_ADMIN_REFUSAL.Conflict)
    const saved = await this.bots.update(
      { id: owner },
      botId,
      { version: bot.version, configuration },
      { author: VERSION_AUTHOR.Admin }
    )
    return saved.ok ? succeeded(sourcesOf(saved.value)) : failed(LIBRARY_ADMIN_REFUSAL.Conflict)
  }

  private async read(id: string): Promise<Result<AdminOutlet, LibraryAdminRefusal>> {
    const outlet = await this.store.find(id)
    return outlet === null ? failed(LIBRARY_ADMIN_REFUSAL.NotFound) : succeeded(outletOf(outlet))
  }

  /** A bot with the id of its owner, in whose name it is read and saved. */
  private async botOf(botId: string): Promise<Result<{ owner: string; bot: StoredBot }, LibraryAdminRefusal>> {
    const owner = await this.store.ownerOf(botId)
    if (owner === null) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const bot = await this.bots.read({ id: owner }, botId)
    return bot.ok ? succeeded({ owner, bot: bot.value }) : failed(LIBRARY_ADMIN_REFUSAL.NotFound)
  }
}
