import type { TelegramLinkState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ChatRepository, JoinedChat, LinkCode } from '../application/chat-repository.js'

const chatOf = (row: { userId: string; chatId: bigint; name: string; joinedAt: Date }): JoinedChat => ({
  ...row,
  chatId: String(row.chatId)
})

interface CodeRow {
  readonly userId: string
  readonly digest: string
  readonly chatId: bigint | null
  readonly state: string
  readonly expiresAt: Date
}

// Only this repository writes the state's column, from the typed constants
const codeOf = ({ chatId, state, ...row }: CodeRow): LinkCode => ({
  ...row,
  state: state as TelegramLinkState,
  ...(chatId !== null && { chatId: String(chatId) })
})

const rowOf = ({ chatId, ...code }: LinkCode): CodeRow => ({
  ...code,
  chatId: chatId === undefined ? null : BigInt(chatId)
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
    return row && codeOf(row)
  }

  async saveCode(code: LinkCode): Promise<void> {
    const data = rowOf(code)
    await this.database.telegramLinkCode.upsert({ where: { userId: code.userId }, create: data, update: data })
  }

  async keepTaken(code: LinkCode): Promise<void> {
    // A newer link of the user is left as it is
    await this.database.telegramLinkCode.createMany({ data: [rowOf(code)], skipDuplicates: true })
  }

  async claimCode(digest: string, now: Date): Promise<LinkCode | null> {
    const row = await this.database.telegramLinkCode.findUnique({ where: { digest } })
    if (row === null) return null
    // The delete names the code as it was read: of two claims at once, one removes it
    const { count } = await this.database.telegramLinkCode.deleteMany({
      where: { digest, state: 'waiting', expiresAt: { gt: now } }
    })
    return count === 1 ? codeOf(row) : null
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
