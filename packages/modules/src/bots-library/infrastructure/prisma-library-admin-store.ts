import {
  ADMIN_BOTS_LIBRARY_SHOW,
  BOT_REVIEW_STATE,
  type BotReviewState,
  REVIEW_BASIS,
  type ReviewBasis,
  userTagColourSchema
} from '@quaerentor/contracts'
import { z } from 'zod'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import {
  type AdminLibraryFigures,
  type AdminLibraryFilter,
  type AdminLibraryKey,
  type AdminLibraryRecord,
  LIBRARY_WRITE,
  type LibraryAdminStore,
  MARK_NOTICE,
  MARK_NOTICE_PAUSE_MS,
  type MarkNotice,
  type LibraryWrite,
  type PublishRightRecord,
  REVIEW_WRITE,
  type AdminRead,
  type ReviewDecided
} from '../application/library-admin-store.js'
import { publicBotWhere } from './public-bot-where.js'
import { EARLIER, keysOf, SNAPSHOT_SELECT, snapshotsOf } from './snapshot-rows.js'
import { unusedImageKeys } from '../../bot-images/index.js'

/** Whether the snapshot that waits (else the public one) and the last decision are those that the admin read. */
const isWhatWasRead = (
  profile: { reviewedAt: Date | null },
  snapshots: ReturnType<typeof snapshotsOf>,
  read: AdminRead
): boolean =>
  (snapshots.waiting ?? snapshots.public)?.id === (read.snapshotId ?? undefined) &&
  (profile.reviewedAt?.getTime() ?? null) === (read.decidedAt?.getTime() ?? null)

const isId = (value: string): boolean => z.uuid().safeParse(value).success

/** A search as the text to find in a column: Prisma passes `contains` to LIKE as it is, so a `%` or a `_` is a character of the text. */
const literal = (search: string): string => search.replace(/[\\%_]/g, (character) => `\\${character}`)

/** The bots that were published, blocked, promoted or marked for the landing page, and are not deleted: the ones the admins' page lists. */
const listedWhere: Prisma.BotProfileWhereInput = {
  bot: { deletedAt: null },
  OR: [
    { published: true },
    { blockedAt: { not: null } },
    { promotedOrder: { not: null } },
    { landingOrder: { not: null } }
  ]
}

/** Whether a bot is among the promoted or on the landing page. */
const hasPlace = ({
  promotedOrder,
  landingOrder
}: {
  promotedOrder: number | null
  landingOrder: number | null
}): boolean => promotedOrder !== null || landingOrder !== null

/** A state that this version does not know keeps the bot out of sight, as a review that has not approved it (as the library's store reads it). */
const reviewOf = (review: string): BotReviewState =>
  Object.values(BOT_REVIEW_STATE).find((known) => known === review) ?? BOT_REVIEW_STATE.Waiting

const basisOf = (basis: string | null): ReviewBasis | null =>
  Object.values(REVIEW_BASIS).find((known) => known === basis) ?? null

/**
 * The bots whose public snapshot was made by an update after an admin last looked at the bot, with no review, so that no update waits (I-199, I-208): the
 * approved ones, and those that have a place among the promoted or on the landing page, whatever their review. The bot's own saves move nothing: only an
 * update does, and an automatic one moves the day of the look along when nothing is marked. A bot with a place that is not approved is marked only while it is
 * public, by the one rule of the library.
 */
const changedIds = async (database: Database): Promise<string[]> => {
  const rows = await database.$queryRaw<{ id: string; approved: boolean }[]>(
    Prisma.sql`
      select p.bot_id::text as id, p.review = ${BOT_REVIEW_STATE.Approved} as approved
      from bot_profiles p
      join bots b on b.id = p.bot_id
      where p.published
        and p.looked_at is not null
        and b.deleted_at is null
        and (p.review = ${BOT_REVIEW_STATE.Approved} or p.promoted_order is not null or p.landing_order is not null)
        and exists (select 1 from bot_snapshots s where s.bot_id = p.bot_id and s.status = ${SNAPSHOT_STATUS.Public} and s.made_at > p.looked_at)
        and not exists (select 1 from bot_snapshots w where w.bot_id = p.bot_id and w.status = ${SNAPSHOT_STATUS.Waiting})`
  )
  const placed = rows.filter(({ approved }) => !approved).map(({ id }) => id)
  const seen =
    placed.length === 0
      ? []
      : await database.botProfile.findMany({
          where: { AND: [publicBotWhere, { botId: { in: placed } }] },
          select: { botId: true }
        })
  const seenIds = new Set(seen.map(({ botId }) => botId))
  return rows.filter(({ id, approved }) => approved || seenIds.has(id)).map(({ id }) => id)
}

/** What the filter of the page asks, as a condition of the profiles; the one rule of the library is `publicBotWhere`, never written again. */
function whereOf(
  { search, show, tagKey }: AdminLibraryFilter,
  changed: readonly string[] = []
): Prisma.BotProfileWhereInput {
  const shown: Prisma.BotProfileWhereInput = (() => {
    switch (show) {
      case ADMIN_BOTS_LIBRARY_SHOW.Public:
        return publicBotWhere
      case ADMIN_BOTS_LIBRARY_SHOW.Blocked:
        return { blockedAt: { not: null } }
      case ADMIN_BOTS_LIBRARY_SHOW.Hidden:
        return { published: true, blockedAt: null, NOT: publicBotWhere }
      case ADMIN_BOTS_LIBRARY_SHOW.Promoted:
        return { promotedOrder: { not: null } }
      case ADMIN_BOTS_LIBRARY_SHOW.Landing:
        return { landingOrder: { not: null } }
      case ADMIN_BOTS_LIBRARY_SHOW.Waiting:
        // A first publishing that no admin decided yet, or an update that waits (a rejected first publishing keeps its snapshot, and does not wait)
        return {
          published: true,
          review: { not: BOT_REVIEW_STATE.Rejected },
          snapshots: { some: { status: SNAPSHOT_STATUS.Waiting } }
        }
      case ADMIN_BOTS_LIBRARY_SHOW.Changed:
        return { botId: { in: [...changed] } }
      default:
        return {}
    }
  })()
  const found: Prisma.BotProfileWhereInput =
    search === ''
      ? {}
      : {
          OR: [
            { bot: { name: { contains: literal(search), mode: 'insensitive' } } },
            { bot: { user: { email: { contains: literal(search), mode: 'insensitive' } } } },
            ...(isId(search) ? [{ botId: search }, { bot: { userId: search } }] : [])
          ]
        }
  const tagged: Prisma.BotProfileWhereInput = tagKey === null ? {} : { bot: { tagKeys: { has: tagKey } } }
  return { AND: [listedWhere, shown, found, tagged] }
}

/** The store of the admin's bots library: it reads the profiles and their users, and writes the profile columns and the user's right. */
export class PrismaLibraryAdminStore implements LibraryAdminStore {
  constructor(private readonly database: Database) {}

  async keys(filter: AdminLibraryFilter): Promise<readonly AdminLibraryKey[]> {
    const changed = filter.show === ADMIN_BOTS_LIBRARY_SHOW.Changed ? await changedIds(this.database) : []
    return this.database.botProfile.findMany({
      where: whereOf(filter, changed),
      select: { botId: true, publishedAt: true, promotedOrder: true, landingOrder: true }
    })
  }

  async records(botIds: readonly string[]): Promise<readonly AdminLibraryRecord[]> {
    const rows = await this.database.botProfile.findMany({
      where: { botId: { in: [...botIds] }, bot: { deletedAt: null } },
      select: {
        botId: true,
        published: true,
        publishedAt: true,
        anonymous: true,
        blockedAt: true,
        blockedReason: true,
        promotedOrder: true,
        landingOrder: true,
        review: true,
        reviewReason: true,
        reviewBasis: true,
        reviewAskedAt: true,
        reviewedAt: true,
        lookedAt: true,
        snapshots: {
          where: { status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
          select: SNAPSHOT_SELECT
        },
        reviewRule: {
          select: {
            id: true,
            tags: { select: { tag: { select: { id: true, title: true, colour: true } } } }
          }
        },
        bot: {
          select: {
            name: true,
            tagKeys: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
                access: true,
                mayPublish: true,
                deletion: { select: { userId: true } }
              }
            }
          }
        }
      }
    })
    return rows.map(({ bot, review, reviewRule, snapshots: rowsOf, ...profile }) => {
      const snapshots = snapshotsOf(rowsOf)
      return {
        botId: profile.botId,
        name: bot.name,
        owner: { id: bot.user.id, email: bot.user.email, name: bot.user.name },
        ownerFacts: {
          active: bot.user.access === USER_ACCESS.Active,
          deleting: bot.user.deletion !== null,
          mayPublish: bot.user.mayPublish,
          named: bot.user.name !== null
        },
        tags: bot.tagKeys,
        published: profile.published,
        publishedAt: profile.publishedAt,
        anonymous: profile.anonymous,
        blockedAt: profile.blockedAt,
        blockedReason: profile.blockedReason,
        promotedOrder: profile.promotedOrder,
        landingOrder: profile.landingOrder,
        review: reviewOf(review),
        reviewReason: profile.reviewReason,
        reviewBasis: basisOf(profile.reviewBasis),
        reviewRule:
          reviewRule === null
            ? null
            : {
                id: reviewRule.id,
                tags: reviewRule.tags
                  .map(({ tag }) => ({ id: tag.id, title: tag.title, colour: userTagColourSchema.parse(tag.colour) }))
                  .sort((first, second) => first.title.localeCompare(second.title))
              },
        reviewAskedAt: profile.reviewAskedAt,
        reviewedAt: profile.reviewedAt,
        changedSinceApproval:
          (reviewOf(review) === BOT_REVIEW_STATE.Approved || hasPlace(profile)) &&
          profile.lookedAt !== null &&
          snapshots.waiting === null &&
          snapshots.public !== null &&
          snapshots.public.madeAt > profile.lookedAt,
        snapshots
      }
    })
  }

  async figures(): Promise<AdminLibraryFigures> {
    const count = (show: AdminLibraryFilter['show']): Promise<number> =>
      this.database.botProfile.count({ where: whereOf({ search: '', show, tagKey: null }) })
    const [publicBots, blocked, hidden, promoted, landing, waiting, changed] = await Promise.all([
      this.keys({ search: '', show: ADMIN_BOTS_LIBRARY_SHOW.Public, tagKey: null }),
      count(ADMIN_BOTS_LIBRARY_SHOW.Blocked),
      count(ADMIN_BOTS_LIBRARY_SHOW.Hidden),
      count(ADMIN_BOTS_LIBRARY_SHOW.Promoted),
      count(ADMIN_BOTS_LIBRARY_SHOW.Landing),
      count(ADMIN_BOTS_LIBRARY_SHOW.Waiting),
      changedIds(this.database).then((ids) => ids.length)
    ])
    return { publicIds: publicBots.map(({ botId }) => botId), blocked, hidden, promoted, landing, waiting, changed }
  }

  async setBlock(botId: string, reason: string | null, at: Date): Promise<LibraryWrite> {
    const live = { botId, bot: { deletedAt: null } }
    const changed =
      reason === null
        ? await this.database.botProfile.updateMany({
            where: { ...live, blockedAt: { not: null } },
            data: { blockedAt: null, blockedReason: null, updatedAt: at }
          })
        : await this.database.botProfile.updateMany({
            where: { ...live, blockedAt: null },
            data: { blockedAt: at, blockedReason: reason, updatedAt: at }
          })
    return changed.count > 0 ? LIBRARY_WRITE.Changed : this.unchangedOrMissing(botId)
  }

  async setPromotion(botId: string, order: number | null, at: Date): Promise<LibraryWrite> {
    return this.setPlace(botId, 'promotedOrder', order, at)
  }

  async setLanding(botId: string, order: number | null, at: Date): Promise<LibraryWrite> {
    return this.setPlace(botId, 'landingOrder', order, at)
  }

  async approve(botId: string, at: Date, read: AdminRead): Promise<ReviewDecided> {
    return this.decide(botId, async (transaction, profile, snapshots, keysOfSnapshot) => {
      const { waiting, public: current } = snapshots
      // What the admin read is what is approved: another snapshot, or a decision that another admin made since, is not decided on unread
      if (!isWhatWasRead(profile, snapshots, read)) return { write: REVIEW_WRITE.Stale, released: [] }
      if (waiting !== null) {
        const released = current === null ? [] : keysOfSnapshot(current.id)
        if (current !== null) await transaction.botSnapshot.update({ where: { id: current.id }, data: EARLIER })
        await transaction.botSnapshot.update({ where: { id: waiting.id }, data: { status: SNAPSHOT_STATUS.Public } })
        await transaction.botProfile.update({
          where: { botId },
          data: {
            review: BOT_REVIEW_STATE.Approved,
            reviewReason: null,
            updateReason: null,
            reviewedAt: at,
            // An admin who approves has looked at what the public will see
            lookedAt: at,
            changeToldAt: null,
            everPublic: true,
            updatedAt: at
          }
        })
        return { write: REVIEW_WRITE.Approved, released, ...(current !== null && { update: true as const }) }
      }
      // An approved bot, or one that has a place, whose snapshot was updated with no review: looked at again, so that only an update after this one is marked
      if ((profile.review !== BOT_REVIEW_STATE.Approved && !profile.placed) || current === null) {
        return { write: REVIEW_WRITE.NotWaiting, released: [] }
      }
      if (profile.lookedAt === null || current.madeAt <= profile.lookedAt) {
        return { write: REVIEW_WRITE.Unchanged, released: [] }
      }
      await transaction.botProfile.update({
        where: { botId },
        data: {
          lookedAt: at,
          // The admins are told again of the next change
          changeToldAt: null,
          ...(profile.review === BOT_REVIEW_STATE.Approved && { reviewedAt: at }),
          updatedAt: at
        }
      })
      return { write: REVIEW_WRITE.Looked, released: [] }
    })
  }

  async reject(botId: string, reason: string, at: Date, read: AdminRead): Promise<ReviewDecided> {
    return this.decide(botId, async (transaction, profile, snapshots, keysOfSnapshot) => {
      const { waiting, public: current } = snapshots
      if (!isWhatWasRead(profile, snapshots, read)) return { write: REVIEW_WRITE.Stale, released: [] }
      if (waiting !== null && current !== null) {
        // An update: it is dropped, the public snapshot stays public, and its user reads the reason
        await transaction.botSnapshot.delete({ where: { id: waiting.id } })
        await transaction.botProfile.update({ where: { botId }, data: { updateReason: reason, updatedAt: at } })
        return { write: REVIEW_WRITE.Rejected, released: keysOfSnapshot(waiting.id) }
      }
      if (waiting !== null && profile.review === BOT_REVIEW_STATE.Waiting) {
        // A publishing that no admin read: the bot is not public until its user asks again; its snapshot stays, for the admin to read
        await transaction.botProfile.update({
          where: { botId },
          data: { review: BOT_REVIEW_STATE.Rejected, reviewReason: reason, reviewedAt: at, updatedAt: at }
        })
        return { write: REVIEW_WRITE.Rejected, released: [] }
      }
      return {
        write: profile.review === BOT_REVIEW_STATE.Rejected ? REVIEW_WRITE.Unchanged : REVIEW_WRITE.NotWaiting,
        released: []
      }
    })
  }

  /**
   * A decision on a review, made with the profile locked: it is made against the snapshots as they are at that moment, one after the other with an
   * update of the user's and with another admin's decision.
   */
  private async decide(
    botId: string,
    act: (
      transaction: Prisma.TransactionClient,
      profile: { review: BotReviewState; reviewedAt: Date | null; lookedAt: Date | null; placed: boolean },
      snapshots: ReturnType<typeof snapshotsOf>,
      keysOfSnapshot: (id: string) => string[]
    ) => Promise<ReviewDecided>
  ): Promise<ReviewDecided> {
    return this.database.$transaction(async (transaction) => {
      const [held] = await transaction.$queryRaw<
        { review: string; reviewed_at: Date | null; looked_at: Date | null; placed: boolean }[]
      >`
        select p.review, p.reviewed_at, p.looked_at, (p.promoted_order is not null or p.landing_order is not null) as placed
        from bot_profiles p join bots b on b.id = p.bot_id
        where p.bot_id = ${botId}::uuid and p.published and b.deleted_at is null
        for update of p`
      if (held === undefined) return { write: REVIEW_WRITE.Missing, released: [] }
      const rows = await transaction.botSnapshot.findMany({
        where: { botId, status: { in: [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting] } },
        select: SNAPSHOT_SELECT
      })
      const decided = await act(
        transaction,
        { review: reviewOf(held.review), reviewedAt: held.reviewed_at, lookedAt: held.looked_at, placed: held.placed },
        snapshotsOf(rows),
        (id) => keysOf(rows.find((row) => row.id === id) ?? { imageKey: null, coverImageKey: null })
      )
      return { ...decided, released: await unusedImageKeys(transaction, decided.released) }
    })
  }

  async ownerOf(botId: string): Promise<string | null> {
    const found = await this.database.botProfile.findFirst({
      where: { botId, published: true, bot: { deletedAt: null } },
      select: { bot: { select: { userId: true } } }
    })
    return found?.bot.userId ?? null
  }

  async rightOf(userId: string): Promise<PublishRightRecord | null> {
    const user = await this.database.user.findUnique({
      where: { id: userId },
      select: { mayPublish: true, publishDeniedReason: true }
    })
    if (user === null) return null
    const publishedBots = await this.database.botProfile.count({
      where: { published: true, bot: { userId, deletedAt: null } }
    })
    return {
      mayPublish: user.mayPublish,
      // A reason is told only while the right is taken
      reason: user.mayPublish ? null : user.publishDeniedReason,
      publishedBots
    }
  }

  async setRight(userId: string, reason: string | null): Promise<LibraryWrite> {
    const changed =
      reason === null
        ? await this.database.user.updateMany({
            where: { id: userId, mayPublish: false },
            data: { mayPublish: true, publishDeniedReason: null }
          })
        : await this.database.user.updateMany({
            where: { id: userId, mayPublish: true },
            data: { mayPublish: false, publishDeniedReason: reason }
          })
    if (changed.count > 0) return LIBRARY_WRITE.Changed
    return (await this.database.user.count({ where: { id: userId } })) > 0
      ? LIBRARY_WRITE.Unchanged
      : LIBRARY_WRITE.Missing
  }

  private async setPlace(
    botId: string,
    column: 'promotedOrder' | 'landingOrder',
    order: number | null,
    at: Date
  ): Promise<LibraryWrite> {
    const live = { botId, bot: { deletedAt: null } }
    // A place set on a bot that had none is told apart, since only that is news for the author
    if (order !== null) {
      const placed = await this.database.botProfile.updateMany({
        where: { ...live, [column]: null },
        data: { [column]: order, updatedAt: at }
      })
      if (placed.count > 0) {
        await this.look(botId, at)
        return LIBRARY_WRITE.Placed
      }
    }
    const changed = await this.database.botProfile.updateMany({
      // Only a profile that holds another place changes (the place is none, or another number)
      where: {
        ...live,
        ...(order === null ? { [column]: { not: null } } : { [column]: { not: order } })
      },
      data: { [column]: order, updatedAt: at }
    })
    if (changed.count > 0 && order !== null) await this.look(botId, at)
    return changed.count > 0 ? LIBRARY_WRITE.Changed : this.unchangedOrMissing(botId)
  }

  /**
   * An admin who gives a place has looked at the bot as it is, so it is marked by what its user changes after this (I-208). A mark that stands is kept,
   * since the admin did not read the change by giving a place; a bot that was never looked at (a place given by an older version) starts now.
   */
  private async look(botId: string, at: Date): Promise<void> {
    await this.database.$executeRaw`
      update bot_profiles p set looked_at = ${at}, change_told_at = null
      where p.bot_id = ${botId}::uuid
        and (p.looked_at is null
          or not exists (select 1 from bot_snapshots s where s.bot_id = p.bot_id and s.status = ${SNAPSHOT_STATUS.Public} and s.made_at > p.looked_at))`
  }

  async claimMarkNotice(botId: string, mark: MarkNotice, at: Date): Promise<boolean> {
    const column = mark === MARK_NOTICE.Promoted ? 'promotedToldAt' : 'landingToldAt'
    const claimed = await this.database.botProfile.updateMany({
      where: {
        botId,
        OR: [{ [column]: null }, { [column]: { lte: new Date(at.getTime() - MARK_NOTICE_PAUSE_MS) } }]
      },
      data: { [column]: at }
    })
    return claimed.count > 0
  }

  private async unchangedOrMissing(botId: string): Promise<LibraryWrite> {
    const found = await this.database.botProfile.count({ where: { botId, bot: { deletedAt: null } } })
    return found > 0 ? LIBRARY_WRITE.Unchanged : LIBRARY_WRITE.Missing
  }
}
