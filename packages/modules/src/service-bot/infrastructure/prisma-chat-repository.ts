import type { TelegramLinkState } from '@quaerentor/contracts'
import { type Clock, systemClock } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { READER_STATE } from '../../readers/index.js'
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
  constructor(
    private readonly database: Database,
    private readonly clock: Clock = systemClock
  ) {}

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
    return this.database.$transaction(async (transaction) => {
      const chat = await transaction.telegramChat.findUnique({ where: { userId }, select: { chatId: true } })
      await transaction.telegramLinkCode.deleteMany({ where: { userId } })
      const { count } = await transaction.telegramChat.deleteMany({ where: { userId } })
      if (chat !== null) await this.stopReader(transaction, chat.chatId)
      return count > 0
    })
  }

  async leaveOfTelegram(chatId: string): Promise<boolean> {
    const id = BigInt(chatId)
    return this.database.$transaction(async (transaction) => {
      const { count } = await transaction.telegramChat.deleteMany({ where: { chatId: id } })
      await this.stopReader(transaction, id)
      return count > 0
    })
  }

  /**
   * The person who leaves a chat of the service's bot, or blocks it, stops being sent anything, a reader's posts too: one truth of the chat and of
   * the reader (phase 27). A removed reader stays removed, with the stop kept beside the record, so that an admin's "Add back" does not send
   * to them against it (task 27.3).
   */
  private async stopReader(transaction: Prisma.TransactionClient, telegramId: bigint): Promise<void> {
    // The row is held, so that an admin's "Add back" does not slip between the two writes and lose the stop
    await transaction.$queryRaw`select 1 from telegram_readers where telegram_id = ${telegramId} for update`
    await transaction.telegramReader.updateMany({
      where: { telegramId, state: READER_STATE.Active },
      data: { state: READER_STATE.Stopped, stateAt: this.clock.now() }
    })
    await transaction.telegramReader.updateMany({
      where: { telegramId, state: READER_STATE.Removed },
      data: { stoppedWhileRemoved: true, wantsBack: false }
    })
  }
}
