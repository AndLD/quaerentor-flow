import { TELEGRAM_LINK_STATE } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { Incoming, ReplyLanguage } from '../domain/incoming.js'
import { digestOfCode } from '../domain/link-code.js'
import { type Reply, replyText } from '../domain/replies.js'
import type { BotApi } from './bot-api.js'
import type { ChatRepository } from './chat-repository.js'

/** The runner's side of the joining (record 0013): what the service's bot does with a message of a private chat. */
export class AnswerUpdates {
  constructor(
    private readonly repository: ChatRepository,
    private readonly api: Pick<BotApi, 'send'>,
    private readonly clock: Clock,
    private readonly siteUrl: string,
    private readonly log: Logger
  ) {}

  async handle(said: Incoming): Promise<void> {
    if (said.kind === 'blocked') {
      await this.repository.leaveOfTelegram(said.chatId)
      return
    }
    await this.reply(said.chatId, await this.answer(said), said.language)
  }

  private async answer(said: Exclude<Incoming, { kind: 'blocked' }>): Promise<Reply> {
    if (said.kind === 'other') return 'other'
    if (said.kind === 'stop') {
      return (await this.repository.leaveOfTelegram(said.chatId)) ? 'stopped' : 'notJoined'
    }
    if (said.code === undefined) return 'other'
    const code = await this.repository.claimCode(digestOfCode(said.code), this.clock.now())
    if (code === null) return 'ended'
    const joined = await this.repository.chatOfTelegram(said.chatId)
    const elsewhere = joined !== null && joined.userId !== code.userId
    if (elsewhere && code.chatId !== said.chatId) {
      // The chat of another account is not moved without a word: the page of the code's account asks to confirm it
      await this.repository.keepTaken({ ...code, chatId: said.chatId, state: TELEGRAM_LINK_STATE.Taken })
      return 'taken'
    }
    try {
      await this.repository.join({
        userId: code.userId,
        chatId: said.chatId,
        name: said.name,
        joinedAt: this.clock.now()
      })
    } catch (error) {
      // The account was erased meanwhile, or another chat of it was joined at the same moment: the person is not left without an answer
      this.log.warn({ err: error }, "a chat could not be joined to the service's Telegram bot")
      return 'ended'
    }
    this.log.info({ userId: code.userId }, "a chat was joined to the service's Telegram bot")
    return elsewhere ? 'moved' : 'joined'
  }

  /** A reply that cannot be sent changes nothing of what was done. */
  private async reply(chatId: string, reply: Reply, language: ReplyLanguage): Promise<void> {
    try {
      await this.api.send(chatId, replyText(reply, language, this.siteUrl))
    } catch (error) {
      this.log.warn({ err: error, reply }, "the service's Telegram bot could not reply")
    }
  }
}
