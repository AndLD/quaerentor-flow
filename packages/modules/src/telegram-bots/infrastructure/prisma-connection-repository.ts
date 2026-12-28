import { CONNECTION_STATE, type ConnectionProblem, type ConnectionState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ConnectionRepository } from '../application/repositories.js'
import type { ConnectionRecord } from '../application/records.js'

interface Row {
  botId: string
  userId: string
  byUserId: string | null
  userTelegramBotId: string
  telegramUserId: bigint
  state: string
  problem: string | null
  requestId: number
  chatId: bigint | null
  chatTitle: string | null
  chatUsername: string | null
  photo: string | null
  sharedWith: string[]
  createdAt: Date
  expiresAt: Date
}

const recordOf = (row: Row): ConnectionRecord => {
  const { botId, userId, requestId, sharedWith, createdAt, expiresAt } = row
  return {
    botId,
    userId,
    ...(row.byUserId !== null && { byUserId: row.byUserId }),
    userBotId: row.userTelegramBotId,
    telegramUserId: String(row.telegramUserId),
    state: row.state as ConnectionState,
    ...(row.problem !== null && { problem: row.problem as ConnectionProblem }),
    requestId,
    ...(row.chatId !== null && {
      channel: {
        chatId: String(row.chatId),
        title: row.chatTitle ?? '',
        ...(row.chatUsername !== null && { username: row.chatUsername }),
        ...(row.photo !== null && { photo: row.photo })
      }
    }),
    sharedWith,
    createdAt,
    expiresAt
  }
}

const dataOf = ({
  channel,
  userBotId,
  telegramUserId,
  problem,
  sharedWith,
  byUserId,
  ...connection
}: ConnectionRecord): Row => ({
  ...connection,
  byUserId: byUserId ?? null,
  userTelegramBotId: userBotId,
  telegramUserId: BigInt(telegramUserId),
  problem: problem ?? null,
  chatId: channel === undefined ? null : BigInt(channel.chatId),
  chatTitle: channel?.title ?? null,
  chatUsername: channel?.username ?? null,
  photo: channel?.photo ?? null,
  sharedWith: [...sharedWith]
})

export class PrismaConnectionRepository implements ConnectionRepository {
  constructor(private readonly database: Database) {}

  async ofBot(botId: string): Promise<ConnectionRecord | null> {
    const row = await this.database.channelConnection.findUnique({ where: { botId } })
    return row === null ? null : recordOf(row)
  }

  async start(connection: ConnectionRecord): Promise<void> {
    const data = dataOf(connection)
    const { telegramBotId } = await this.database.userTelegramBot.findUniqueOrThrow({
      where: { id: connection.userBotId },
      select: { telegramBotId: true }
    })
    await this.database.$transaction([
      // Telegram gives a bot's updates to one asker: the newest wait of it is the one served
      this.database.channelConnection.updateMany({
        where: {
          userTelegramBot: { telegramBotId },
          botId: { not: connection.botId },
          state: { in: [CONNECTION_STATE.Waiting, CONNECTION_STATE.Shared, CONNECTION_STATE.Confirmed] }
        },
        data: { state: CONNECTION_STATE.Ended }
      }),
      this.database.channelConnection.upsert({ where: { botId: connection.botId }, create: data, update: data })
    ])
  }

  async update(connection: ConnectionRecord): Promise<boolean> {
    const { count } = await this.database.channelConnection.updateMany({
      where: { botId: connection.botId, requestId: connection.requestId },
      data: dataOf(connection)
    })
    return count === 1
  }

  async pending(now: Date): Promise<ConnectionRecord[]> {
    const rows = await this.database.channelConnection.findMany({
      where: { state: { in: [CONNECTION_STATE.Waiting, CONNECTION_STATE.Confirmed] }, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' }
    })
    return rows.map(recordOf)
  }

  async delete(botId: string): Promise<boolean> {
    const { count } = await this.database.channelConnection.deleteMany({ where: { botId } })
    return count === 1
  }
}
