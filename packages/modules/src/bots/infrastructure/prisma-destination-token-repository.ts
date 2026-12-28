import type { Database } from '../../database/index.js'
import type { DestinationTokenRepository, StoredToken } from '../application/destination-token-repository.js'

export class PrismaDestinationTokenRepository implements DestinationTokenRepository {
  constructor(private readonly database: Database) {}

  async save({ botId, destinationId, record, hint, keyId, at, telegramBotId, ownerId }: StoredToken): Promise<boolean> {
    const source = telegramBotId ?? null
    // The renewal of the copies of a Telegram bot's token changes the copies that still are there: one that a handover deleted meanwhile does not come back
    if (ownerId === undefined && telegramBotId !== undefined) {
      const { count } = await this.database.botSecret.updateMany({
        where: { botId, destinationId, telegramBotId },
        data: { record, hint, keyId, updatedAt: at }
      })
      return count > 0
    }
    return this.database.$transaction(async (transaction) => {
      // The check of the channel took time: the bot may have been handed over or deleted since, and a token of the former owner is never written into it
      if (ownerId !== undefined) {
        const live = await transaction.$queryRaw<{ id: string }[]>`
          select id from bots where id = ${botId}::uuid and user_id = ${ownerId}::uuid and deleted_at is null for update`
        if (live.length === 0) return false
      }
      await transaction.botSecret.upsert({
        where: { botId_destinationId: { botId, destinationId } },
        create: { botId, destinationId, record, hint, keyId, telegramBotId: source, createdAt: at, updatedAt: at },
        update: { record, hint, keyId, telegramBotId: source, updatedAt: at }
      })
      return true
    })
  }

  copiesOf(telegramBotId: string): Promise<{ botId: string; destinationId: string }[]> {
    return this.database.botSecret.findMany({
      where: { telegramBotId },
      select: { botId: true, destinationId: true }
    })
  }

  async deleteCopies(telegramBotId: string): Promise<void> {
    await this.database.botSecret.deleteMany({ where: { telegramBotId } })
  }

  async delete(botId: string, destinationId: string): Promise<boolean> {
    const { count } = await this.database.botSecret.deleteMany({ where: { botId, destinationId } })
    return count === 1
  }

  async recordOf(botId: string, destinationId: string): Promise<string | null> {
    const row = await this.database.botSecret.findUnique({ where: { botId_destinationId: { botId, destinationId } } })
    return row?.record ?? null
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<StoredToken[]> {
    const rows = await this.database.botSecret.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(({ botId, destinationId, record, hint, keyId: rowKeyId, updatedAt }) => ({
      botId,
      destinationId,
      record,
      hint,
      keyId: rowKeyId,
      at: updatedAt
    }))
  }

  async replaceRecord({ botId, destinationId, record, keyId }: StoredToken, previous: string): Promise<void> {
    // A rotation never moves updatedAt: the user's save is what the page shows
    await this.database.botSecret.updateMany({
      where: { botId, destinationId, record: previous },
      data: { record, keyId }
    })
  }
}
