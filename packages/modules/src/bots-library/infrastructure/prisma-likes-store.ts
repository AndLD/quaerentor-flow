import type { Database } from '../../database/index.js'
import type { LikesStore } from '../application/library-likes.js'
import { publicBotWhere } from './public-bot-where.js'

/** The likes in the database (task 25.5): `bot_likes` holds a row for a user and a bot, once, by its primary key. */
export class PrismaLikesStore implements LikesStore {
  constructor(private readonly database: Database) {}

  async ownerOfPublicBot(botId: string): Promise<string | null> {
    const row = await this.database.botProfile.findFirst({
      where: { botId, ...publicBotWhere },
      select: { bot: { select: { userId: true } } }
    })
    return row?.bot.userId ?? null
  }

  async add(userId: string, botId: string, at: Date): Promise<void> {
    // The key is (bot, user): two presses at once insert one row, and the other finds it there
    await this.database.botLike.createMany({ data: [{ botId, userId, createdAt: at }], skipDuplicates: true })
  }

  async remove(userId: string, botId: string): Promise<void> {
    await this.database.botLike.deleteMany({ where: { botId, userId } })
  }

  async among(userId: string, botIds: readonly string[]): Promise<{ liked: string[]; own: string[] }> {
    if (botIds.length === 0) return { liked: [], own: [] }
    const publicBots = await this.database.botProfile.findMany({
      where: { botId: { in: [...botIds] }, ...publicBotWhere },
      select: { botId: true, bot: { select: { userId: true } } }
    })
    const ids = publicBots.map(({ botId }) => botId)
    const likes = await this.database.botLike.findMany({
      where: { userId, botId: { in: ids } },
      select: { botId: true }
    })
    return {
      liked: likes.map(({ botId }) => botId),
      own: publicBots.filter(({ bot }) => bot.userId === userId).map(({ botId }) => botId)
    }
  }
}
