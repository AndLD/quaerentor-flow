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
import {
  type AdminLibraryFigures,
  type AdminLibraryFilter,
  type AdminLibraryKey,
  type AdminLibraryRecord,
  LIBRARY_WRITE,
  type LibraryAdminStore,
  type LibraryWrite,
  type PublishRightRecord,
  REVIEW_WRITE,
  type ReviewWrite
} from '../application/library-admin-store.js'
import { publicBotWhere } from './public-bot-where.js'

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

/** A state that this version does not know keeps the bot out of sight, as a review that has not approved it (as the library's store reads it). */
const reviewOf = (review: string): BotReviewState =>
  Object.values(BOT_REVIEW_STATE).find((known) => known === review) ?? BOT_REVIEW_STATE.Waiting

const basisOf = (basis: string | null): ReviewBasis | null =>
  Object.values(REVIEW_BASIS).find((known) => known === basis) ?? null

/**
 * The approved bots that were changed since an admin approved or looked at them again: the user changed the profile (its edit date), the settings were
 * saved again (a version newer than the approval), or the bot was renamed (its name is not the approved one). A change of the settings or of the
 * profile that the public does not read moves none of these.
 */
const changedIds = (database: Database): Promise<string[]> =>
  database
    .$queryRaw<{ id: string }[]>(
      Prisma.sql`
        select p.bot_id::text as id
        from bot_profiles p
        join bots b on b.id = p.bot_id
        where p.review = ${BOT_REVIEW_STATE.Approved}
          and p.published
          and p.reviewed_at is not null
          and b.deleted_at is null
          and (
            p.edited_at > p.reviewed_at
            or b.name is distinct from p.reviewed_name
            or exists (select 1 from bot_versions v where v.bot_id = b.id and v.version > 0 and v.created_at > p.reviewed_at)
          )`
    )
    .then((rows) => rows.map(({ id }) => id))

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
        return { published: true, review: BOT_REVIEW_STATE.Waiting }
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
        reviewedName: true,
        editedAt: true,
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
            versions: { orderBy: { version: 'desc' }, take: 1, select: { createdAt: true } },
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
    return rows.map(({ bot, review, reviewRule, ...profile }) => ({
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
        reviewOf(review) === BOT_REVIEW_STATE.Approved &&
        profile.reviewedAt !== null &&
        ((profile.editedAt !== null && profile.editedAt > profile.reviewedAt) ||
          bot.name !== profile.reviewedName ||
          (bot.versions[0] !== undefined && bot.versions[0].createdAt > profile.reviewedAt))
    }))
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

  async approve(botId: string, at: Date, seen: Date): Promise<ReviewWrite> {
    const [record] = await this.records([botId])
    if (record === undefined) return REVIEW_WRITE.Missing
    if (record.review === BOT_REVIEW_STATE.None) return REVIEW_WRITE.NotWaiting
    // An approved bot that is not marked as changed has nothing to approve or to look at again
    if (record.review === BOT_REVIEW_STATE.Approved && !record.changedSinceApproval) return REVIEW_WRITE.Unchanged
    // What the admin read is what is approved: a bot that its user changed after the admin read it (the profile, the pictures, the settings, the
    // name) or that another admin decided on meanwhile is not approved unseen, and is read again
    const bot = await this.database.bot.findFirst({
      where: { id: botId, deletedAt: null },
      select: {
        name: true,
        updatedAt: true,
        profile: { select: { updatedAt: true } },
        versions: { where: { version: { gt: 0 } }, orderBy: { version: 'desc' }, take: 1, select: { createdAt: true } }
      }
    })
    if (bot === null) return REVIEW_WRITE.Missing
    const changedAfter = [bot.updatedAt, bot.profile?.updatedAt, bot.versions[0]?.createdAt].some(
      (moment) => moment !== undefined && moment > seen
    )
    if (changedAfter) return REVIEW_WRITE.Stale
    const decided = await this.database.botProfile.updateMany({
      where: {
        botId,
        published: true,
        updatedAt: { lte: seen },
        review: { in: [BOT_REVIEW_STATE.Waiting, BOT_REVIEW_STATE.Rejected, BOT_REVIEW_STATE.Approved] }
      },
      data: {
        review: BOT_REVIEW_STATE.Approved,
        reviewReason: null,
        reviewedAt: at,
        reviewedName: bot.name,
        updatedAt: at
      }
    })
    if (decided.count === 0) return REVIEW_WRITE.Stale
    // Looked at again: the approval is renewed as of now, so that only a change after this one is marked
    return record.review === BOT_REVIEW_STATE.Approved ? REVIEW_WRITE.Looked : REVIEW_WRITE.Approved
  }

  async reject(botId: string, reason: string, at: Date): Promise<ReviewWrite> {
    const decided = await this.database.botProfile.updateMany({
      where: { botId, published: true, bot: { deletedAt: null }, review: BOT_REVIEW_STATE.Waiting },
      data: { review: BOT_REVIEW_STATE.Rejected, reviewReason: reason, reviewedAt: at, updatedAt: at }
    })
    if (decided.count > 0) return REVIEW_WRITE.Rejected
    const found = await this.database.botProfile.findFirst({
      where: { botId, bot: { deletedAt: null } },
      select: { review: true }
    })
    if (found === null) return REVIEW_WRITE.Missing
    return reviewOf(found.review) === BOT_REVIEW_STATE.Rejected ? REVIEW_WRITE.Unchanged : REVIEW_WRITE.NotWaiting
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
    const changed = await this.database.botProfile.updateMany({
      // Only a profile that holds another place changes (the place is none, or another number)
      where: {
        ...live,
        ...(order === null ? { [column]: { not: null } } : { OR: [{ [column]: null }, { [column]: { not: order } }] })
      },
      data: { [column]: order, updatedAt: at }
    })
    return changed.count > 0 ? LIBRARY_WRITE.Changed : this.unchangedOrMissing(botId)
  }

  private async unchangedOrMissing(botId: string): Promise<LibraryWrite> {
    const found = await this.database.botProfile.count({ where: { botId, bot: { deletedAt: null } } })
    return found > 0 ? LIBRARY_WRITE.Unchanged : LIBRARY_WRITE.Missing
  }
}
