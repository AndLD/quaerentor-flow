import { BOT_REVIEW_STATE, COVER_COLOR, type BotReviewState, type CoverColor } from '@quaerentor/contracts'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import type {
  BotsLibraryStore,
  BotWithProfile,
  ProfileChange,
  StoredProfile,
  StoredPublicBot
} from '../application/bots-library-store.js'
import { publicBotWhere } from './public-bot-where.js'

/** How many of the newest public bots the suggestions of the tags read: the most used tags of the library are among them. */
const MOST_BOTS_READ_FOR_TAGS = 2000

interface ProfileRow {
  readonly published: boolean
  readonly publishedAt: Date | null
  readonly anonymous: boolean
  readonly description: string
  readonly imageKey: string | null
  readonly coverImageKey: string | null
  readonly coverColor: string | null
  readonly blockedAt: Date | null
  readonly blockedReason: string | null
  readonly promotedOrder: number | null
  readonly review: string
  readonly reviewReason: string | null
}

const colorOf = (color: string | null): CoverColor | null =>
  Object.values(COVER_COLOR).find((known) => known === color) ?? null
const reviewOf = (review: string): BotReviewState =>
  // A state that this version does not know keeps the bot out of sight, as a review that has not approved it
  Object.values(BOT_REVIEW_STATE).find((known) => known === review) ?? BOT_REVIEW_STATE.Waiting

/** What a bot that never made a profile has: nothing published, no picture, nothing set by the admins. */
const NO_PROFILE: StoredProfile = {
  published: false,
  publishedAt: null,
  anonymous: false,
  description: '',
  imageKey: null,
  coverImageKey: null,
  coverColor: null,
  blockedReason: null,
  blocked: false,
  promoted: false,
  review: BOT_REVIEW_STATE.None,
  reviewReason: null
}

const profileOf = (row: ProfileRow | null): StoredProfile =>
  row === null
    ? NO_PROFILE
    : {
        published: row.published,
        publishedAt: row.publishedAt,
        anonymous: row.anonymous,
        description: row.description,
        imageKey: row.imageKey,
        coverImageKey: row.coverImageKey,
        coverColor: colorOf(row.coverColor),
        blockedReason: row.blockedReason,
        blocked: row.blockedAt !== null,
        promoted: row.promotedOrder !== null,
        review: reviewOf(row.review),
        reviewReason: row.reviewReason
      }

/** The store of the bots library, over the bots and their users (it reads them, and writes only the profiles). */
export class PrismaBotsLibraryStore implements BotsLibraryStore {
  constructor(private readonly database: Database) {}

  async profileOf(userId: string, botId: string): Promise<BotWithProfile | null> {
    const row = await this.database.bot.findFirst({
      where: { id: botId, userId },
      select: {
        id: true,
        name: true,
        deletedAt: true,
        profile: true,
        user: {
          select: {
            access: true,
            mayPublish: true,
            publishDeniedReason: true,
            name: true,
            deletion: { select: { userId: true } }
          }
        }
      }
    })
    if (row === null) return null
    const { user } = row
    return {
      botId: row.id,
      name: row.name,
      deleted: row.deletedAt !== null,
      profile: profileOf(row.profile),
      owner: {
        active: user.access === USER_ACCESS.Active,
        deleting: user.deletion !== null,
        mayPublish: user.mayPublish,
        named: user.name !== null,
        publishDeniedReason: user.publishDeniedReason,
        name: user.name
      }
    }
  }

  async saveProfile(userId: string, botId: string, change: ProfileChange, at: Date): Promise<boolean> {
    const bot = await this.database.bot.count({ where: { id: botId, userId, deletedAt: null } })
    if (bot === 0) return false
    const data = {
      ...(change.published !== undefined && { published: change.published }),
      ...(change.publishedAt !== undefined && { publishedAt: change.publishedAt }),
      ...(change.anonymous !== undefined && { anonymous: change.anonymous }),
      ...(change.description !== undefined && { description: change.description }),
      ...(change.coverColor !== undefined && { coverColor: change.coverColor }),
      ...(change.review !== undefined && {
        review: change.review.state,
        reviewReason: null,
        reviewBasis: change.review.basis,
        reviewRuleId: change.review.ruleId,
        reviewAskedAt: change.review.askedAt
      }),
      // What the public reads of the profile changed: an approved bot is then marked for the admins to look again (the first publishing is not an edit)
      ...(change.edited === true && { editedAt: at }),
      updatedAt: at
    }
    await this.database.botProfile.upsert({
      where: { botId },
      create: { botId, ...data, createdAt: at },
      update: data
    })
    return true
  }

  async publicBot(botId: string): Promise<StoredPublicBot | null> {
    const row = await this.database.botProfile.findFirst({
      where: { botId, ...publicBotWhere },
      select: {
        description: true,
        publishedAt: true,
        anonymous: true,
        imageKey: true,
        coverImageKey: true,
        coverColor: true,
        promotedOrder: true,
        review: true,
        reviewReason: true,
        published: true,
        blockedAt: true,
        blockedReason: true,
        bot: {
          select: {
            id: true,
            name: true,
            user: { select: { name: true, avatarKey: true } },
            versions: { orderBy: { version: 'desc' }, take: 1, select: { configuration: true } }
          }
        }
      }
    })
    const configuration = row?.bot.versions[0]?.configuration
    if (row === null || row.publishedAt === null || configuration === undefined) return null
    const author = row.anonymous ? { name: null, avatarKey: null } : row.bot.user
    return {
      id: row.bot.id,
      name: row.bot.name,
      configuration,
      profile: { ...profileOf(row), publishedAt: row.publishedAt },
      author
    }
  }

  async previewBot(userId: string, botId: string, now: Date): Promise<StoredPublicBot | null> {
    const bot = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      select: {
        id: true,
        name: true,
        profile: true,
        user: { select: { name: true, avatarKey: true } },
        versions: { orderBy: { version: 'desc' }, take: 1, select: { configuration: true } }
      }
    })
    const configuration = bot?.versions[0]?.configuration
    if (bot === null || configuration === undefined) return null
    const profile = profileOf(bot.profile)
    return {
      id: bot.id,
      name: bot.name,
      configuration,
      // Not published yet: the day it would be published on
      profile: { ...profile, publishedAt: profile.publishedAt ?? now },
      author: profile.anonymous ? { name: null, avatarKey: null } : bot.user
    }
  }

  async publicTagKeys(userId: string): Promise<readonly (readonly string[])[]> {
    const rows = await this.database.botProfile.findMany({
      where: { AND: [publicBotWhere, { bot: { userId: { not: userId }, tagKeys: { isEmpty: false } } }] },
      select: { bot: { select: { tagKeys: true } } },
      orderBy: { publishedAt: 'desc' },
      take: MOST_BOTS_READ_FOR_TAGS
    })
    return rows.map(({ bot }) => bot.tagKeys)
  }
}
