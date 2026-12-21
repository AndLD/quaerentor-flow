import { TELEGRAM_BOT_KIND, type TelegramBotKind } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { UserBotRepository } from '../application/repositories.js'
import type { UserBotRecord } from '../application/records.js'

interface Row {
  id: string
  userId: string
  telegramBotId: bigint
  ownerId: bigint | null
  username: string
  name: string
  kind: string
  record: string
  hint: string
  keyId: string
  createdAt: Date
  updatedAt: Date
}

const recordOf = ({ telegramBotId, ownerId, kind, ...row }: Row): UserBotRecord => ({
  ...row,
  telegramBotId: String(telegramBotId),
  ...(ownerId !== null && { ownerId: String(ownerId) }),
  kind: kind as TelegramBotKind
})

export class PrismaUserBotRepository implements UserBotRepository {
  constructor(private readonly database: Database) {}

  async list(userId: string): Promise<UserBotRecord[]> {
    const rows = await this.database.userTelegramBot.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
    return rows.map(recordOf)
  }

  async find(userId: string, id: string): Promise<UserBotRecord | null> {
    const row = await this.database.userTelegramBot.findFirst({ where: { id, userId } })
    return row === null ? null : recordOf(row)
  }

  async ofTelegramBot(telegramBotId: string): Promise<UserBotRecord[]> {
    const rows = await this.database.userTelegramBot.findMany({ where: { telegramBotId: BigInt(telegramBotId) } })
    return rows.map(recordOf)
  }

  async ofKind(kind: TelegramBotKind): Promise<UserBotRecord[]> {
    const rows = await this.database.userTelegramBot.findMany({ where: { kind } })
    return rows.map(recordOf)
  }

  async save({ telegramBotId, ownerId, ...bot }: UserBotRecord): Promise<void> {
    const data = {
      ...bot,
      telegramBotId: BigInt(telegramBotId),
      ownerId: ownerId === undefined ? null : BigInt(ownerId)
    }
    await this.database.userTelegramBot.upsert({
      where: { userId_telegramBotId: { userId: bot.userId, telegramBotId: data.telegramBotId } },
      create: data,
      // A pasted token never takes a managed bot back to an own one, though it was read as one before this save
      update: {
        ...data,
        id: undefined,
        createdAt: undefined,
        ...(bot.kind === TELEGRAM_BOT_KIND.Own && { kind: undefined, ownerId: undefined })
      }
    })
  }

  async delete(id: string): Promise<void> {
    await this.database.userTelegramBot.deleteMany({ where: { id } })
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<UserBotRecord[]> {
    const rows = await this.database.userTelegramBot.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(recordOf)
  }

  async replaceRecord(id: string, record: string, keyId: string, previous: string): Promise<void> {
    // A rotation never moves updatedAt
    await this.database.userTelegramBot.updateMany({ where: { id, record: previous }, data: { record, keyId } })
  }
}
