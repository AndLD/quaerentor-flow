import type { TelegramLinkState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ChatRepository, JoinedChat, LinkCode } from '../application/chat-repository.js'

const chatOf = (row: { userId: string; chatId: bigint; name: string; joinedAt: Date }): JoinedChat => ({
  ...row,
  chatId: String(row.chatId)
})

export class PrismaChatRepository implements ChatRepository {
  constructor(private readonly database: Database) {}

  async chatOfUser(userId: string): Promise<JoinedChat | null> {
    const row = await this.database.telegramChat.findUnique({ where: { userId } })
    return row && chatOf(row)
  }

  async chatOfTelegram(chatId: string): Promise<JoinedChat | null> {
    const row = await this.database.telegramChat.findUnique({ where: { chatId: BigInt(chatId) } })
    return row && chatOf(row)
  }

  async codeOfUser(userId: string): Promise<LinkCode | null> {
    const row = await this.database.telegramLinkCode.findUnique({ where: { userId } })
    // Only this repository writes the column, from the typed constants
    return row && { ...row, state: row.state as TelegramLinkState }
  }

  async saveCode({ userId, ...code }: LinkCode): Promise<void> {
    await this.database.telegramLinkCode.upsert({ where: { userId }, create: { userId, ...code }, update: code })
  }

  async claimCode(digest: string, now: Date): Promise<LinkCode | null> {
    const row = await this.database.telegramLinkCode.findUnique({ where: { digest } })
    if (row === null) return null
    // The delete names the code as it was read: of two claims at once, one removes it
    const { count } = await this.database.telegramLinkCode.deleteMany({
      where: { digest, state: 'waiting', expiresAt: { gt: now } }
    })
    return count === 1 ? { ...row, state: row.state as TelegramLinkState } : null
  }

  async join({ userId, chatId, name, joinedAt }: JoinedChat): Promise<void> {
    const id = BigInt(chatId)
    await this.database.$transaction([
      this.database.telegramChat.deleteMany({ where: { OR: [{ userId }, { chatId: id }] } }),
      this.database.telegramChat.create({ data: { userId, chatId: id, name, joinedAt } })
    ])
  }

  async leaveOfUser(userId: string): Promise<boolean> {
    const [, left] = await this.database.$transaction([
      this.database.telegramLinkCode.deleteMany({ where: { userId } }),
      this.database.telegramChat.deleteMany({ where: { userId } })
    ])
    return left.count > 0
  }

  async leaveOfTelegram(chatId: string): Promise<boolean> {
    const { count } = await this.database.telegramChat.deleteMany({ where: { chatId: BigInt(chatId) } })
    return count > 0
  }
}
