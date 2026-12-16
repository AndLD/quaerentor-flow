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
 * Asks Telegram's Bot API (`apiUrl`, a stub's in the tests) whether a token serves a channel. Telegram takes the token in the path, so no
 * error of a request leaves this class.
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
    const member = await this.call(token, 'getChatMember', { chat_id: channel, user_id: bot.id })
    if (CHAT_REFUSALS.includes(member.status)) return CHANNEL_REFUSAL.NotFound
    return missingRight(memberAnswer.parse(await member.json()).result)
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
