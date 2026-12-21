import { TELEGRAM_LINK_STATE, type TelegramChat, type TelegramLink } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { digestOfCode, LINK_LIFETIME_MS, linkOf, newLinkCode } from '../domain/link-code.js'
import type { ChatRepository } from './chat-repository.js'

/** The token of `TelegramChats` among the providers. */
export const TELEGRAM_CHATS = Symbol('TelegramChats')

/** The API's side of the joining (record 0013): it knows the bot's public name and never its token. */
export class TelegramChats {
  constructor(
    private readonly repository: ChatRepository,
    private readonly botName: string,
    private readonly clock: Clock,
    private readonly newCode: () => string = newLinkCode
  ) {}

  async of(userId: string): Promise<TelegramChat> {
    const [chat, code] = await Promise.all([this.repository.chatOfUser(userId), this.repository.codeOfUser(userId)])
    const waiting = code !== null && code.expiresAt > this.clock.now()
    return {
      available: this.botName !== '',
      ...(chat && { chat: { name: chat.name, joinedAt: chat.joinedAt.toISOString() } }),
      ...(waiting && { link: { state: code.state, expiresAt: code.expiresAt.toISOString() } })
    }
  }

  /**
   * A new link in place of the earlier one; null when the service has no Telegram bot. With `move`, the link may move the one chat that the
   * earlier link found on another account, and no other: a move is never confirmed before the bot said the chat is taken.
   */
  async link(userId: string, move: boolean): Promise<TelegramLink | null> {
    if (this.botName === '') return null
    const code = this.newCode()
    const now = this.clock.now()
    const expiresAt = new Date(now.getTime() + LINK_LIFETIME_MS)
    const earlier = move ? await this.repository.codeOfUser(userId) : null
    const taken = earlier?.state === TELEGRAM_LINK_STATE.Taken && earlier.expiresAt > now ? earlier.chatId : undefined
    await this.repository.saveCode({
      userId,
      digest: digestOfCode(code),
      ...(taken !== undefined && { chatId: taken }),
      state: TELEGRAM_LINK_STATE.Waiting,
      expiresAt
    })
    return { url: linkOf(this.botName, code), expiresAt: expiresAt.toISOString() }
  }

  leave(userId: string): Promise<boolean> {
    return this.repository.leaveOfUser(userId)
  }
}
