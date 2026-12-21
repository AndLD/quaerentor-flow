import type { Database } from '../../database/index.js'
import type { DestinationTokenRepository, StoredToken } from '../application/destination-token-repository.js'

export class PrismaDestinationTokenRepository implements DestinationTokenRepository {
  constructor(private readonly database: Database) {}

  async save({ botId, destinationId, record, hint, keyId, at, telegramBotId }: StoredToken): Promise<void> {
    const source = telegramBotId ?? null
    await this.database.botSecret.upsert({
      where: { botId_destinationId: { botId, destinationId } },
      create: { botId, destinationId, record, hint, keyId, telegramBotId: source, createdAt: at, updatedAt: at },
      update: { record, hint, keyId, telegramBotId: source, updatedAt: at }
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
