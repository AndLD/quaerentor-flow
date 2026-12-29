import { TELEGRAM_LINK_STATE } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { Incoming, ManagedBot, ReplyLanguage } from '../domain/incoming.js'
import { digestOfCode } from '../domain/link-code.js'
import { type Reply, replyText } from '../domain/replies.js'
import type { BotApi } from './bot-api.js'
import type { ChatRepository } from './chat-repository.js'
import type { ManagedBotListener } from './managed-bot-listener.js'
import type { ReaderChats, WritingPerson } from './reader-chats.js'

/** The runner's side of the joining (record 0013): what the service's bot does with a message of a private chat. */
export class AnswerUpdates {
  constructor(
    private readonly repository: ChatRepository,
    private readonly api: Pick<BotApi, 'send'>,
    private readonly clock: Clock,
    private readonly siteUrl: string,
    private readonly log: Logger,
    private readonly managed: ManagedBotListener | null = null,
    private readonly readers: ReaderChats | null = null
  ) {}

  async handle(said: Incoming): Promise<void> {
    if (said.kind === 'blocked') {
      await this.repository.leaveOfTelegram(said.chatId)
      return
    }
    if (said.kind === 'managed') {
      await this.kept(said.chatId, said.bot, said.language)
      return
    }
    if (said.kind === 'stop') {
      await this.stopped(said)
      return
    }
    const text = this.readers === null ? null : await this.readerAnswer(this.readers, said)
    if (text !== null) await this.send(said.chatId, text, { kind: said.kind })
    else await this.reply(said.chatId, await this.answer(said), said.language)
  }

  /** `/stop`: the chat of an account is left, and so is a reader (both by the same leaving); the person is told of the one that was. */
  private async stopped(said: Extract<Incoming, { kind: 'stop' }>): Promise<void> {
    if (await this.repository.leaveOfTelegram(said.chatId)) {
      await this.reply(said.chatId, 'stopped', said.language)
      return
    }
    const text = (await this.readers?.wrote(personOf(said), 'stop')) ?? null
    if (text !== null) await this.send(said.chatId, text, { kind: said.kind })
    else await this.reply(said.chatId, 'notJoined', said.language)
  }

  /**
   * What a reader is told, or null where the message is for the account's side: a Start with the code of an invitation is the reader's, and
   * anything else is answered to a reader only where the chat is joined to no account (an account's chat keeps its own answers).
   */
  private async readerAnswer(
    readers: ReaderChats,
    said: Exclude<Incoming, { kind: 'blocked' | 'managed' | 'stop' }>
  ): Promise<string | null> {
    const person = personOf(said)
    if (said.kind === 'start' && said.code !== undefined) {
      return readers.isInvitation(said.code) ? readers.invited(person, said.code) : null
    }
    if ((await this.repository.chatOfTelegram(said.chatId)) !== null) {
      await readers.touched(person, said.kind === 'start')
      return null
    }
    return readers.wrote(person, said.kind)
  }

  /** Keeps the bot's token where its owner is a user of the service; anyone else who made one by the service's link is not answered. */
  private async kept(telegramUserId: string, bot: ManagedBot, language: ReplyLanguage): Promise<void> {
    if ((await this.managed?.made(telegramUserId, bot)) === 'made') {
      await this.reply(telegramUserId, 'botMade', language, bot.username)
    }
  }

  private async answer(said: Exclude<Incoming, { kind: 'blocked' | 'managed' | 'stop' }>): Promise<Reply> {
    if (said.kind === 'other') return 'other'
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
  private async reply(chatId: string, reply: Reply, language: ReplyLanguage, bot?: string): Promise<void> {
    await this.send(chatId, replyText(reply, language, this.siteUrl, bot), { reply })
  }

  private async send(chatId: string, text: string, what: object): Promise<void> {
    try {
      await this.api.send(chatId, text)
    } catch (error) {
      this.log.warn({ err: error, ...what }, "the service's Telegram bot could not reply")
    }
  }
}

/** The person who wrote: their id, and the labels as Telegram tells them. */
function personOf(said: Exclude<Incoming, { kind: 'blocked' | 'managed' }>): WritingPerson {
  return {
    telegramId: said.chatId,
    ...(said.username !== undefined && { nickname: said.username }),
    name: said.fullName ?? ('name' in said ? said.name : ''),
    ...(said.phoneLanguage !== undefined && { phoneLanguage: said.phoneLanguage })
  }
}
