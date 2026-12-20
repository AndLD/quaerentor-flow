import { z } from 'zod'
import type { ChatDirectory, ChatRights, TelegramBot, TelegramChat } from '../application/chat-directory.js'

const TIMEOUT_MS = 30_000

const answerSchema = z.object({ ok: z.boolean(), result: z.unknown().optional(), description: z.string().optional() })
const botSchema = z.object({ id: z.number(), username: z.string().optional() })
const chatSchema = z.object({
  id: z.number(),
  title: z.string().optional(),
  username: z.string().optional(),
  is_forum: z.boolean().optional(),
  type: z.string().optional()
})
const memberSchema = z.object({
  status: z.string(),
  can_post_messages: z.boolean().optional(),
  can_delete_messages: z.boolean().optional()
})

/** Telegram did not answer a question; the message never holds a token or an address. */
export class TelegramRefused extends Error {
  constructor(question: string, reason: string) {
    super(`Telegram, asked ${question}: ${reason}`)
    this.name = 'TelegramRefused'
  }
}

/** The questions of the copy to Telegram's Bot API (`apiUrl`, a stub's in the tests): reads only. */
export class TelegramChatDirectory implements ChatDirectory {
  constructor(private readonly apiUrl: string) {}

  async bot(token: string): Promise<TelegramBot> {
    const { id, username } = await this.ask(token, 'getMe', {}, botSchema, "about the copy's bot")
    return { id, username: username ?? null }
  }

  async chat(token: string, chat: string): Promise<TelegramChat> {
    const question = 'about a channel (is its bot an admin of it?)'
    const found = await this.ask(token, 'getChat', { chat_id: chat }, chatSchema, question)
    return {
      id: found.id,
      title: found.title ?? null,
      username: found.username ?? null,
      group: found.type === 'group' || found.type === 'supergroup',
      forum: found.is_forum === true
    }
  }

  async rights(token: string, chatId: number, botId: number): Promise<ChatRights> {
    const member = await this.ask(
      token,
      'getChatMember',
      { chat_id: chatId, user_id: botId },
      memberSchema,
      "about the copy's bot in the test channel"
    )
    const owns = member.status === 'creator'
    const admin = member.status === 'administrator'
    return {
      post: owns || (admin && member.can_post_messages === true),
      remove: owns || (admin && member.can_delete_messages === true)
    }
  }

  private async ask<T>(
    token: string,
    method: string,
    body: Record<string, unknown>,
    schema: z.ZodType<T>,
    question: string
  ): Promise<T> {
    let answer: z.infer<typeof answerSchema>
    try {
      const response = await fetch(`${this.apiUrl}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      answer = answerSchema.parse(await response.json())
    } catch {
      // The error of fetch can hold the address, and the address holds the token
      throw new TelegramRefused(question, 'no answer')
    }
    const result = schema.safeParse(answer.result)
    if (!answer.ok || !result.success) {
      throw new TelegramRefused(question, answer.description ?? 'an answer it cannot read')
    }
    return result.data
  }
}
