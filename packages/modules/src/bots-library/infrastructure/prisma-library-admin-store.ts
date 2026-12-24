import { ADMIN_BOTS_LIBRARY_SHOW, BOT_REVIEW_STATE, type BotReviewState } from '@quaerentor/contracts'
import { z } from 'zod'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import {
  type AdminLibraryFigures,
  type AdminLibraryFilter,
  type AdminLibraryKey,
  type AdminLibraryRecord,
  LIBRARY_WRITE,
  type LibraryAdminStore,
  type LibraryWrite,
  type PublishRightRecord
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

/** What the filter of the page asks, as a condition of the profiles; the one rule of the library is `publicBotWhere`, never written again. */
function whereOf({ search, show, tagKey }: AdminLibraryFilter): Prisma.BotProfileWhereInput {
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
    return this.database.botProfile.findMany({
      where: whereOf(filter),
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
    return rows.map(({ bot, review, ...profile }) => ({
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
      review: reviewOf(review)
    }))
  }

  async figures(): Promise<AdminLibraryFigures> {
    const count = (show: AdminLibraryFilter['show']): Promise<number> =>
      this.database.botProfile.count({ where: whereOf({ search: '', show, tagKey: null }) })
    const [publicBots, blocked, hidden, promoted, landing] = await Promise.all([
      this.keys({ search: '', show: ADMIN_BOTS_LIBRARY_SHOW.Public, tagKey: null }),
      count(ADMIN_BOTS_LIBRARY_SHOW.Blocked),
      count(ADMIN_BOTS_LIBRARY_SHOW.Hidden),
      count(ADMIN_BOTS_LIBRARY_SHOW.Promoted),
      count(ADMIN_BOTS_LIBRARY_SHOW.Landing)
    ])
    return { publicIds: publicBots.map(({ botId }) => botId), blocked, hidden, promoted, landing }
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
