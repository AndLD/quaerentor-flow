import {
  ADMIN_BOTS_LIBRARY_PAGE_SIZE,
  ADMIN_BOTS_LIBRARY_SHOW,
  ADMIN_BOTS_LIBRARY_SORT,
  ADMIN_LIBRARY_STATE,
  type AdminBotsLibraryList,
  type AdminBotsLibrarySearch,
  type AdminBotsLibrarySort,
  type AdminLibraryBot,
  PUBLISH_BLOCK,
  type PublishRight,
  tagKeyOf
} from '@quaerentor/contracts'
import { type Clock, failed, type Notifier, NOTIFICATION_KIND, type Result, succeeded } from '@quaerentor/kernel'
import type { BotFacts } from './public-rule.js'
import { isPublic, publishObstacle } from './public-rule.js'
import type { LibraryCount, LibraryCounts } from './bots-library-store.js'
import {
  type AdminLibraryKey,
  type AdminLibraryRecord,
  LIBRARY_WRITE,
  type LibraryAdminStore,
  type LibraryWrite
} from './library-admin-store.js'

/** The token of `LibraryAdmin` among the providers. */
export const LIBRARY_ADMIN = Symbol('LibraryAdmin')

/** What a change answers: the bot or the right as it stands, and whether this call changed it (a repeat of an act changes nothing). */
export interface Changed<Value> {
  readonly changed: boolean
  readonly value: Value
}

/** Why a change of the admin's bots library was refused: the bot or the user is not there (a bot with no public profile is not either). */
export const LIBRARY_ADMIN_REFUSAL = { NotFound: 'not-found' } as const
export type LibraryAdminRefusal = (typeof LIBRARY_ADMIN_REFUSAL)[keyof typeof LIBRARY_ADMIN_REFUSAL]

const NO_COUNT: LibraryCount = { likes: 0, copies: 0, copiers: 0 }

/** The facts that the one rule of the library reads, of a bot as the admins read it. */
const factsOf = (record: AdminLibraryRecord): BotFacts => ({
  published: record.published,
  deleted: false,
  blocked: record.blockedAt !== null,
  review: record.review,
  anonymous: record.anonymous,
  owner: record.ownerFacts
})

/** A bot of the list, with where it stands: seen by everyone, blocked, hidden by something else, or not published. */
export function adminLibraryBotOf(record: AdminLibraryRecord, count: LibraryCount): AdminLibraryBot {
  const facts = factsOf(record)
  const blocked = record.blockedAt !== null
  const state = blocked
    ? ADMIN_LIBRARY_STATE.Blocked
    : !record.published
      ? ADMIN_LIBRARY_STATE.Unpublished
      : isPublic(facts)
        ? ADMIN_LIBRARY_STATE.Public
        : ADMIN_LIBRARY_STATE.Hidden
  const obstacle = publishObstacle(facts)
  return {
    botId: record.botId,
    name: record.name,
    owner: record.owner,
    anonymous: record.anonymous,
    tags: [...record.tags],
    state,
    // A bot that is not blocked is kept away by the rules of the library or, when none does, by its review
    hiddenBy:
      state === ADMIN_LIBRARY_STATE.Hidden
        ? obstacle === null || obstacle === PUBLISH_BLOCK.BotBlocked
          ? 'review'
          : obstacle
        : null,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    blockedAt: record.blockedAt?.toISOString() ?? null,
    blockedReason: blocked ? record.blockedReason : null,
    promotedOrder: record.promotedOrder,
    landingOrder: record.landingOrder,
    likes: count.likes,
    copies: count.copies,
    copiers: count.copiers
  }
}

type Sorter = (first: AdminLibraryKey, second: AdminLibraryKey, counts: ReadonlyMap<string, LibraryCount>) => number

/** The newest published first; a bot that has no day (one that was never published) last. */
const byNewest: Sorter = (first, second) =>
  (second.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY) -
  (first.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY)

/** By a place, the lowest first, the bots that have none last. */
const byPlace =
  (place: (key: AdminLibraryKey) => number | null): Sorter =>
  (first, second) =>
    (place(first) ?? Number.POSITIVE_INFINITY) - (place(second) ?? Number.POSITIVE_INFINITY)

/** By a count, the highest first. */
const byCount =
  (count: (value: LibraryCount) => number): Sorter =>
  (first, second, counts) =>
    count(counts.get(second.botId) ?? NO_COUNT) - count(counts.get(first.botId) ?? NO_COUNT)

const SORTERS: Readonly<Record<AdminBotsLibrarySort, Sorter>> = {
  [ADMIN_BOTS_LIBRARY_SORT.Published]: byNewest,
  [ADMIN_BOTS_LIBRARY_SORT.Likes]: byCount(({ likes }) => likes),
  [ADMIN_BOTS_LIBRARY_SORT.Copies]: byCount(({ copies }) => copies),
  [ADMIN_BOTS_LIBRARY_SORT.Copiers]: byCount(({ copiers }) => copiers),
  [ADMIN_BOTS_LIBRARY_SORT.Promoted]: byPlace(({ promotedOrder }) => promotedOrder),
  [ADMIN_BOTS_LIBRARY_SORT.Landing]: byPlace(({ landingOrder }) => landingOrder)
}

/**
 * The bots library in the admin area (task 25.7): its bots with their owners and counts, the block of a bot, its place among the promoted and
 * on the landing page, and a user's right to publish. The rule of when a bot is public is the library's, read here and never written again. The
 * owner is told of a block, of its end, and of a right taken or given back. Each route that calls it is guarded by its permission and logged.
 */
export class LibraryAdmin {
  constructor(
    private readonly store: LibraryAdminStore,
    private readonly counts: LibraryCounts,
    private readonly notifier: Pick<Notifier, 'tell'>,
    private readonly clock: Clock
  ) {}

  /** A page of the bots that match, ordered, with the figures of the whole library. */
  async search({
    search = '',
    show = ADMIN_BOTS_LIBRARY_SHOW.Listed,
    sort = ADMIN_BOTS_LIBRARY_SORT.Published,
    tag,
    page = 1
  }: AdminBotsLibrarySearch): Promise<AdminBotsLibraryList> {
    const [keys, figures] = await Promise.all([
      this.store.keys({ search, show, tagKey: tag === undefined ? null : tagKeyOf(tag) }),
      this.store.figures()
    ])
    const [counts, publicCounts] = await Promise.all([
      this.counts.of(keys.map(({ botId }) => botId)),
      this.counts.of(figures.publicIds)
    ])
    const sorter = SORTERS[sort]
    // The bots that tie come the newest published first, and then by id, so that the pages never shuffle
    const ordered = [...keys].sort(
      (first, second) =>
        sorter(first, second, counts) || byNewest(first, second, counts) || first.botId.localeCompare(second.botId)
    )
    const ids = ordered
      .slice((page - 1) * ADMIN_BOTS_LIBRARY_PAGE_SIZE, page * ADMIN_BOTS_LIBRARY_PAGE_SIZE)
      .map(({ botId }) => botId)
    const records = new Map((await this.store.records(ids)).map((record) => [record.botId, record]))
    const bots = ids.flatMap((id) => {
      const record = records.get(id)
      return record === undefined ? [] : [adminLibraryBotOf(record, counts.get(id) ?? NO_COUNT)]
    })
    let likes = 0
    let copies = 0
    let copiers = 0
    for (const id of figures.publicIds) {
      const count = publicCounts.get(id) ?? NO_COUNT
      likes += count.likes
      copies += count.copies
      copiers += count.copiers
    }
    return {
      bots,
      statistics: {
        public: figures.publicIds.length,
        blocked: figures.blocked,
        hidden: figures.hidden,
        promoted: figures.promoted,
        landing: figures.landing,
        likes,
        copies,
        copiers
      },
      total: ordered.length,
      page,
      pages: Math.ceil(ordered.length / ADMIN_BOTS_LIBRARY_PAGE_SIZE)
    }
  }

  /** Blocks a bot with a reason: it leaves the library at once, its runs go on, and its owner is told why (not again for a bot blocked already). */
  block(botId: string, reason: string): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.change(
      botId,
      (at) => this.store.setBlock(botId, reason, at),
      (record) => ({
        kind: NOTIFICATION_KIND.BotLibraryBlocked,
        params: { botName: record.name, reason: record.blockedReason ?? reason }
      })
    )
  }

  /** Ends the block of a bot; its owner is told. */
  unblock(botId: string): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.change(
      botId,
      (at) => this.store.setBlock(botId, null, at),
      (record) => ({
        kind: NOTIFICATION_KIND.BotLibraryUnblocked,
        params: { botName: record.name }
      })
    )
  }

  /** Puts a bot at a place among the promoted, or takes it out when `order` is none. */
  promote(botId: string, order: number | null): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.change(botId, (at) => this.store.setPromotion(botId, order, at))
  }

  /** Marks a bot for the landing page at a place, or takes the mark away when `order` is none. */
  markForLanding(botId: string, order: number | null): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.change(botId, (at) => this.store.setLanding(botId, order, at))
  }

  /** The right of a user to publish, with how many of their bots are switched into the library. */
  async rightOf(userId: string): Promise<PublishRight | null> {
    return this.store.rightOf(userId)
  }

  /** Takes the right of a user to publish, with a reason: their bots are hidden at once, and they are told why. */
  async takeRight(userId: string, reason: string): Promise<Result<Changed<PublishRight>, LibraryAdminRefusal>> {
    const written = await this.store.setRight(userId, reason)
    if (written === LIBRARY_WRITE.Missing) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (written === LIBRARY_WRITE.Changed) {
      await this.notifier.tell(userId, { kind: NOTIFICATION_KIND.PublishRightTaken, params: { reason } })
    }
    return this.rightAnswer(userId, written === LIBRARY_WRITE.Changed)
  }

  /** Gives the right back: their bots that were published return, and they are told. */
  async giveRight(userId: string): Promise<Result<Changed<PublishRight>, LibraryAdminRefusal>> {
    const written = await this.store.setRight(userId, null)
    if (written === LIBRARY_WRITE.Missing) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (written === LIBRARY_WRITE.Changed)
      await this.notifier.tell(userId, { kind: NOTIFICATION_KIND.PublishRightGiven })
    return this.rightAnswer(userId, written === LIBRARY_WRITE.Changed)
  }

  private async rightAnswer(
    userId: string,
    changed: boolean
  ): Promise<Result<Changed<PublishRight>, LibraryAdminRefusal>> {
    const right = await this.store.rightOf(userId)
    return right === null ? failed(LIBRARY_ADMIN_REFUSAL.NotFound) : succeeded({ changed, value: right })
  }

  /** Writes a change of a profile, tells the owner of it when it changed, and answers the bot as the list shows it. */
  private async change(
    botId: string,
    write: (at: Date) => Promise<LibraryWrite>,
    notice?: (record: AdminLibraryRecord) => Parameters<Notifier['tell']>[1]
  ): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    const written = await write(this.clock.now())
    if (written === LIBRARY_WRITE.Missing) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const [record] = await this.store.records([botId])
    if (record === undefined) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const changed = written === LIBRARY_WRITE.Changed
    // The owner is told before anything else is read, so that a failed read does not leave a change that nobody was told of
    if (changed && notice !== undefined) await this.notifier.tell(record.owner.id, notice(record))
    const bot = adminLibraryBotOf(record, (await this.counts.of([botId])).get(botId) ?? NO_COUNT)
    return succeeded({ changed, value: bot })
  }
}
