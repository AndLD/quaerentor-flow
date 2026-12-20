import { telegramTargetOf } from '@quaerentor/contracts'
import { z } from 'zod'
import { CHANNEL_REFUSAL, type ChannelCheck, type ChannelRefusal } from '../application/channel-check.js'

/** Telegram's answer to `getMe`: the bot that the token belongs to. */
const botAnswer = z.object({ ok: z.literal(true), result: z.object({ id: z.number(), is_bot: z.boolean() }) })

/** Telegram's answer to `getChatMember` for the bot itself; the right to post is named for channels only. */
const memberAnswer = z.object({
  ok: z.literal(true),
  result: z.object({
    status: z.string(),
    can_post_messages: z.boolean().optional(),
    can_delete_messages: z.boolean().optional()
  })
})

/** Telegram's answer to `getChat`: a forum is a group with topics. */
const chatAnswer = z.object({ ok: z.literal(true), result: z.object({ is_forum: z.boolean().optional() }) })

const TIMEOUT_MS = 10_000
/** Telegram answers a wrong token 401 and a malformed one 404. */
const TOKEN_REFUSALS = [401, 404]
/** A chat that does not exist, or one the bot is not in. */
const CHAT_REFUSALS = [400, 403]

const OWNER = 'creator'
const ADMINISTRATOR = 'administrator'

type Member = z.infer<typeof memberAnswer>['result']

/** What the bot's own membership of a channel lacks. */
function missingRight({ status, can_post_messages, can_delete_messages }: Member): ChannelRefusal | null {
  if (status === OWNER) return null
  if (status !== ADMINISTRATOR) return CHANNEL_REFUSAL.NotAdmin
  if (can_post_messages === false) return CHANNEL_REFUSAL.NoPostRight
  return can_delete_messages === true ? null : CHANNEL_REFUSAL.NoDeleteRight
}

/**
 * Asks Telegram's Bot API (`apiUrl`, a stub's in the tests) whether a token serves a channel, or one topic of a forum group. In a group an
 * administrator has no separate right to post, and Telegram names none. No method of the Bot API reads a topic, so a topic is tried with the
 * "typing" sign, which posts nothing. Telegram takes the token in the path, so no error of a request leaves this class.
 */
export class TelegramChannelCheck implements ChannelCheck {
  constructor(private readonly apiUrl: string) {}

  async refusalOf(token: string, channel: string): Promise<ChannelRefusal | null> {
    try {
      return await this.ask(token, channel)
    } catch {
      return CHANNEL_REFUSAL.Unavailable
    }
  }

  private async ask(token: string, channel: string): Promise<ChannelRefusal | null> {
    const me = await this.call(token, 'getMe', {})
    if (TOKEN_REFUSALS.includes(me.status)) return CHANNEL_REFUSAL.Token
    const { result: bot } = botAnswer.parse(await me.json())
    if (!bot.is_bot) return CHANNEL_REFUSAL.Token
    const { chat, topic } = telegramTargetOf(channel)
    const member = await this.call(token, 'getChatMember', { chat_id: chat, user_id: bot.id })
    if (CHAT_REFUSALS.includes(member.status)) return CHANNEL_REFUSAL.NotFound
    const missing = missingRight(memberAnswer.parse(await member.json()).result)
    if (missing !== null || topic === undefined) return missing
    return this.topicRefusal(token, chat, topic)
  }

  private async topicRefusal(token: string, chat: string, topic: number): Promise<ChannelRefusal | null> {
    const read = await this.call(token, 'getChat', { chat_id: chat })
    if (CHAT_REFUSALS.includes(read.status)) return CHANNEL_REFUSAL.NotFound
    if (chatAnswer.parse(await read.json()).result.is_forum !== true) return CHANNEL_REFUSAL.NotForum
    const tried = await this.call(token, 'sendChatAction', {
      chat_id: chat,
      message_thread_id: topic,
      action: 'typing'
    })
    if (CHAT_REFUSALS.includes(tried.status)) return CHANNEL_REFUSAL.TopicUnavailable
    return tried.ok ? null : CHANNEL_REFUSAL.Unavailable
  }

  private call(token: string, method: string, body: Record<string, unknown>): Promise<Response> {
    return fetch(`${this.apiUrl}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  }
}
