import {
  ADMIN_BOTS_LIBRARY_PAGE_SIZE,
  BOT_REVIEW_STATE,
  REVIEW_BASIS,
  ADMIN_BOTS_LIBRARY_SHOW,
  ADMIN_BOTS_LIBRARY_SORT,
  ADMIN_LIBRARY_STATE,
  type AdminBotsLibraryList,
  type AdminBotsLibrarySearch,
  type AdminBotsLibrarySort,
  type AdminLibraryBot,
  LIBRARY_DIFFERENCE,
  type LibraryDifference,
  type PublicBot,
  type PublicBotRuns,
  PUBLISH_BLOCK,
  type PublishRight,
  tagKeyOf
} from '@quaerentor/contracts'
import {
  type Clock,
  failed,
  type Logger,
  type Notifier,
  NOTIFICATION_KIND,
  type Result,
  succeeded
} from '@quaerentor/kernel'
import type { BotFacts } from './public-rule.js'
import { isPublic, publishObstacle } from './public-rule.js'
import type { BotSnapshots, LibraryCount, LibraryCounts } from './bots-library-store.js'
import { differencesOf } from './snapshot-content.js'
import {
  type AdminLibraryKey,
  type AdminLibraryRecord,
  type AdminRead,
  LIBRARY_WRITE,
  type LibraryAdminStore,
  MARK_NOTICE,
  type MarkNotice,
  type LibraryWrite,
  REVIEW_WRITE,
  type ReviewDecided
} from './library-admin-store.js'
import type { BotImages } from '../../bot-images/index.js'
import type { BotsLibrary } from './bots-library.js'

/** The token of `LibraryAdmin` among the providers. */
export const LIBRARY_ADMIN = Symbol('LibraryAdmin')

/** What a change answers: the bot or the right as it stands, and whether this call changed it (a repeat of an act changes nothing). */
export interface Changed<Value> {
  readonly changed: boolean
  readonly value: Value
  /** An approved bot that was changed was marked as looked at again, which is not an approval. */
  readonly looked?: boolean
}

/** Why a change of the admin's bots library was refused: the bot or the user is not there (a bot with no public profile is not either). */
export const LIBRARY_ADMIN_REFUSAL = {
  NotFound: 'not-found',
  /** The bot was never asked to wait for a review, or is approved already and so cannot be rejected (task 25.10). */
  NotWaiting: 'not-waiting',
  /** The bot was changed after the admin read it (task 25.10). */
  Stale: 'stale'
} as const
export type LibraryAdminRefusal = (typeof LIBRARY_ADMIN_REFUSAL)[keyof typeof LIBRARY_ADMIN_REFUSAL]

const NO_COUNT: LibraryCount = { likes: 0, copies: 0, copiers: 0, presses: 0 }

/** The facts that the one rule of the library reads, of a bot as the admins read it. */
const factsOf = (record: AdminLibraryRecord): BotFacts => ({
  published: record.published,
  deleted: false,
  blocked: record.blockedAt !== null,
  review: record.review,
  anonymous: record.anonymous,
  snapshot: record.snapshots.public !== null,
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
    landing: [...record.landing],
    likes: count.likes,
    copies: count.copies,
    copiers: count.copiers,
    channelPresses: count.presses,
    snapshotId: (record.snapshots.waiting ?? record.snapshots.public)?.id ?? null,
    review: {
      state: record.review,
      reason: record.review === BOT_REVIEW_STATE.Rejected ? record.reviewReason : null,
      basis: record.reviewBasis,
      ruleTags:
        record.reviewBasis === REVIEW_BASIS.Tags ? (record.reviewRule?.tags.map((tag) => ({ ...tag })) ?? null) : null,
      askedAt: record.reviewAskedAt?.toISOString() ?? null,
      decidedAt: record.reviewedAt?.toISOString() ?? null,
      // A bot that is not approved, and has a place, is marked only while everyone sees it (I-208)
      changedSinceApproval:
        record.changedSinceApproval &&
        (record.review === BOT_REVIEW_STATE.Approved || state === ADMIN_LIBRARY_STATE.Public),
      waitingAt: record.snapshots.waiting?.madeAt.toISOString() ?? null,
      differences: differencesOfWaiting(record.snapshots)
    }
  }
}

/** What the snapshot that waits differs in from the public one, for an update; none for a publishing that no admin read yet, which has nothing to differ from. */
function differencesOfWaiting({ waiting, public: current }: BotSnapshots): LibraryDifference[] {
  if (waiting === null || current === null) return []
  return waiting.content === null || current.content === null
    ? [LIBRARY_DIFFERENCE.Other]
    : differencesOf(waiting.content, current.content, waiting.fingerprint === current.fingerprint)
}

type Sorter = (first: AdminLibraryKey, second: AdminLibraryKey, counts: ReadonlyMap<string, LibraryCount>) => number

/** The newest published first; a bot that has no day (one that was never published) last. */
const byNewest: Sorter = (first, second) =>
  (second.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY) -
  (first.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY)

/** By the place among the promoted, the lowest first, the bots that have none last. */
const byPromotion: Sorter = (first, second) =>
  (first.promotedOrder ?? Number.POSITIVE_INFINITY) - (second.promotedOrder ?? Number.POSITIVE_INFINITY)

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
  [ADMIN_BOTS_LIBRARY_SORT.Promoted]: byPromotion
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
    private readonly clock: Clock,
    private readonly library: Pick<BotsLibrary, 'reviewOf' | 'follow'>,
    private readonly images: Pick<BotImages, 'discardUnused'>,
    private readonly log: Pick<Logger, 'warn'>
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
    let channelPresses = 0
    for (const id of figures.publicIds) {
      const count = publicCounts.get(id) ?? NO_COUNT
      likes += count.likes
      copies += count.copies
      copiers += count.copiers
      channelPresses += count.presses
    }
    return {
      bots,
      statistics: {
        public: figures.publicIds.length,
        blocked: figures.blocked,
        hidden: figures.hidden,
        promoted: figures.promoted,
        landing: figures.landing,
        waiting: figures.waiting,
        changed: figures.changed,
        likes,
        copies,
        copiers,
        channelPresses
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
    return this.change(
      botId,
      (at) => this.store.setPromotion(botId, order, at),
      undefined,
      (record, at) => this.tellOfMark(record, MARK_NOTICE.Promoted, at)
    )
  }

  /**
   * Tells the authors of the bots that were chosen for the landing page for the first time (I-200, I-234): each one the rules of the notice hold for, that is, a bot that
   * is public now and whose author was not told of this mark within the day. A bot that was deleted meanwhile has no one to tell.
   */
  async tellOfLanding(botIds: readonly string[], at: Date): Promise<void> {
    for (const record of await this.store.records(botIds)) await this.tellOfMark(record, MARK_NOTICE.Landing, at)
  }

  /**
   * Approves a bot that waits (or was rejected): it is public at once and its user is told. On an approved bot that was changed since, it only marks
   * it as looked at again, and nobody is told. A bot that was never asked to wait cannot be approved.
   */
  async approve(botId: string, read: AdminRead): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.decide(
      botId,
      (at) => this.store.approve(botId, at, read),
      (record) => ({
        kind: NOTIFICATION_KIND.BotLibraryApproved,
        params: { botName: record.name }
      })
    )
  }

  /** Rejects a bot that waits, with a reason that its user is told; a bot that is approved or was never asked to wait cannot be rejected (block it instead). */
  async reject(
    botId: string,
    reason: string,
    read: AdminRead
  ): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    return this.decide(
      botId,
      (at) => this.store.reject(botId, reason, at, read),
      (record) => ({ kind: NOTIFICATION_KIND.BotLibraryRejected, params: { botName: record.name, reason } })
    )
  }

  /**
   * A bot as everyone would read it, from the snapshot that waits for a review (else the public one), also while the bot is not public yet, for the
   * admin who reviews it: what they approve is exactly this.
   */
  async preview(botId: string): Promise<PublicBot | null> {
    return (await this.library.reviewOf(botId))?.bot ?? null
  }

  /** The last runs of that bot as everyone would read them on the page that the preview shows. */
  async previewRuns(botId: string): Promise<PublicBotRuns | null> {
    return (await this.library.reviewOf(botId))?.runs ?? null
  }

  private async decide(
    botId: string,
    write: (at: Date) => Promise<ReviewDecided>,
    notice: (record: AdminLibraryRecord) => Parameters<Notifier['tell']>[1]
  ): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    const { write: written, released, update } = await write(this.clock.now())
    // The pictures of a snapshot that went are deleted if nothing shows them now; a failure to delete changes nothing
    await this.images.discardUnused(released)
    if (written === REVIEW_WRITE.Missing) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    if (written === REVIEW_WRITE.NotWaiting) return failed(LIBRARY_ADMIN_REFUSAL.NotWaiting)
    if (written === REVIEW_WRITE.Stale) return failed(LIBRARY_ADMIN_REFUSAL.Stale)
    const [record] = await this.store.records([botId])
    if (record === undefined) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const decided = written === REVIEW_WRITE.Approved || written === REVIEW_WRITE.Rejected
    // A bot approved while something else keeps it out (a block, a right taken) is not in the library, and its owner is not told that it is
    const told =
      written === REVIEW_WRITE.Rejected ||
      (written === REVIEW_WRITE.Approved && adminLibraryBotOf(record, NO_COUNT).state === ADMIN_LIBRARY_STATE.Public)
    // The owner is told right after the write, as for a block; a look at an approved bot tells no one
    if (decided && told) await this.notifier.tell(record.owner.id, notice(record))
    // What the bot's runs found while the update waited follows the approval at once, if no change by hand came since (I-211); a first publishing that is
    // approved is only what the admin read. It never fails the decision, which is made, and the next run or the next press brings it again
    if (written === REVIEW_WRITE.Approved && update === true) {
      await this.library.follow(botId).catch((error: unknown) => {
        this.log.warn(
          { botId, error: String(error) },
          'the public snapshot of a bot did not follow its sources after an approval'
        )
      })
    }
    const bot = adminLibraryBotOf(record, (await this.counts.of([botId])).get(botId) ?? NO_COUNT)
    return succeeded({
      changed: written !== REVIEW_WRITE.Unchanged,
      value: bot,
      ...(written === REVIEW_WRITE.Looked && { looked: true })
    })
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

  /**
   * Tells the author of a bot that an admin promoted it, or chose it for the landing page (I-200), when it is public now and was not told of this
   * mark within the day. The bot is named by its public snapshot, as everyone reads it, and never the admin; an anonymous bot's author is told as any other.
   */
  private async tellOfMark(record: AdminLibraryRecord, mark: MarkNotice, at: Date): Promise<void> {
    const name = record.snapshots.public?.content?.name
    if (name === undefined || !isPublic(factsOf(record))) return
    if (!(await this.store.claimMarkNotice(record.botId, mark, at))) return
    await this.notifier.tell(record.owner.id, {
      kind:
        mark === MARK_NOTICE.Promoted ? NOTIFICATION_KIND.BotLibraryPromoted : NOTIFICATION_KIND.BotLibraryOnLanding,
      params: { botName: name, botId: record.botId }
    })
  }

  /** Writes a change of a profile, tells the owner of it when it changed, and answers the bot as the list shows it. */
  private async change(
    botId: string,
    write: (at: Date) => Promise<LibraryWrite>,
    notice?: (record: AdminLibraryRecord) => Parameters<Notifier['tell']>[1],
    placed?: (record: AdminLibraryRecord, at: Date) => Promise<void>
  ): Promise<Result<Changed<AdminLibraryBot>, LibraryAdminRefusal>> {
    const at = this.clock.now()
    const written = await write(at)
    if (written === LIBRARY_WRITE.Missing) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const [record] = await this.store.records([botId])
    if (record === undefined) return failed(LIBRARY_ADMIN_REFUSAL.NotFound)
    const changed = written === LIBRARY_WRITE.Changed || written === LIBRARY_WRITE.Placed
    // The owner is told before anything else is read, so that a failed read does not leave a change that nobody was told of
    if (written === LIBRARY_WRITE.Changed && notice !== undefined)
      await this.notifier.tell(record.owner.id, notice(record))
    if (written === LIBRARY_WRITE.Placed && placed !== undefined) await placed(record, at)
    const bot = adminLibraryBotOf(record, (await this.counts.of([botId])).get(botId) ?? NO_COUNT)
    return succeeded({ changed, value: bot })
  }
}
