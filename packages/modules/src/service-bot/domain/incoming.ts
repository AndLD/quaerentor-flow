import { z } from 'zod'

// What Telegram tells the service's bot, as far as it answers it: a message of a private chat, or the chat's block of the bot.

const chat = z.object({ id: z.number().int(), type: z.string() })

const update = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      chat,
      from: z
        .object({
          first_name: z.string(),
          last_name: z.string().optional(),
          username: z.string().optional(),
          language_code: z.string().optional()
        })
        .optional(),
      text: z.string().optional()
    })
    .optional(),
  my_chat_member: z.object({ chat, new_chat_member: z.object({ status: z.string() }) }).optional(),
  // A bot the service's bot manages was made, or its token or owner changed (21.10); `user` owns it
  managed_bot: z
    .object({
      user: z.object({ id: z.number().int(), language_code: z.string().optional() }),
      bot: z.object({ id: z.number().int(), username: z.string(), first_name: z.string() })
    })
    .optional()
})

/** A Telegram bot that the service's bot manages, as Telegram tells of it. */
export interface ManagedBot {
  readonly id: string
  /** Without the `@` */
  readonly username: string
  readonly name: string
}

/** The languages of the bot's replies, those of the service (the contracts' `BotLanguage`, which a domain does not import). */
export const REPLY_LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const
/** The language of the bot's replies: that of a person's Telegram (or account) when it is one that is offered, else English. */
export type ReplyLanguage = (typeof REPLY_LANGUAGES)[number]

/** The person behind a chat, as far as Telegram tells it; a field is there only where it is known. */
interface FromChat {
  readonly chatId: string
  /** The Telegram username, without the `@` */
  readonly username?: string
  /** The person's own name, where `name` is not it: a `start` names a person by the username when there is one */
  readonly fullName?: string
  /** The `language_code` of their Telegram */
  readonly phoneLanguage?: string
}

export type Incoming =
  | (FromChat & {
      readonly kind: 'start'
      readonly code?: string
      readonly name: string
      readonly language: ReplyLanguage
    })
  | (FromChat & { readonly kind: 'stop'; readonly language: ReplyLanguage })
  | (FromChat & { readonly kind: 'other'; readonly language: ReplyLanguage })
  | (FromChat & { readonly kind: 'blocked' })
  /** `chatId` is the Telegram id of the bot's owner: the id of their private chat */
  | (FromChat & { readonly kind: 'managed'; readonly bot: ManagedBot; readonly language: ReplyLanguage })

const PRIVATE = 'private'
/** The status of a member who blocked the bot. */
const BLOCKED = 'kicked'
/** `/start <code>` or `/stop`, with the bot's name after the command where Telegram adds it. */
const COMMAND = /^\/(start|stop)(?:@\w+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/

/** The language of a Telegram `language_code` (`uk`, `ru-RU`, `fr`) or of an account's `language`, among the `offered` ones, else English. */
export const replyLanguageOf = (
  code: string | undefined,
  offered: readonly ReplyLanguage[] = REPLY_LANGUAGES
): ReplyLanguage => offered.find((language) => code?.toLowerCase().startsWith(language) === true) ?? 'en'

/** The update's id, to confirm it, and what it says; nothing for what the bot does not answer, such as a group's message. */
export function incomingOf(
  payload: unknown,
  offered: readonly ReplyLanguage[] = REPLY_LANGUAGES
): { readonly id?: number; readonly said?: Incoming } {
  const parsed = update.safeParse(payload)
  if (!parsed.success) {
    const id = z.object({ update_id: z.number().int() }).safeParse(payload)
    return id.success ? { id: id.data.update_id } : {}
  }
  const { update_id: id, message, my_chat_member: member, managed_bot: managed } = parsed.data
  if (managed !== undefined) {
    const { user, bot } = managed
    const made = { id: String(bot.id), username: bot.username, name: bot.first_name }
    return {
      id,
      said: {
        kind: 'managed',
        chatId: String(user.id),
        bot: made,
        language: replyLanguageOf(user.language_code, offered)
      }
    }
  }
  if (member !== undefined) {
    const blocked = member.chat.type === PRIVATE && member.new_chat_member.status === BLOCKED
    return blocked ? { id, said: { kind: 'blocked', chatId: String(member.chat.id) } } : { id }
  }
  if (message === undefined || message.chat.type !== PRIVATE) return { id }
  const { from, text } = message
  const chatId = String(message.chat.id)
  const language = replyLanguageOf(from?.language_code, offered)
  const fullName = [from?.first_name, from?.last_name].filter(Boolean).join(' ')
  const person = {
    chatId,
    ...(from?.username !== undefined && { username: from.username }),
    ...(from?.language_code !== undefined && { phoneLanguage: from.language_code })
  }
  const [, command, code] = COMMAND.exec(text ?? '') ?? []
  if (command === 'stop') {
    return { id, said: { kind: 'stop', ...person, ...(fullName !== '' && { fullName }), language } }
  }
  if (command !== 'start') {
    return { id, said: { kind: 'other', ...person, ...(fullName !== '' && { fullName }), language } }
  }
  const name = from?.username !== undefined ? `@${from.username}` : fullName
  return {
    id,
    said: {
      kind: 'start',
      ...person,
      ...(from?.username !== undefined && fullName !== '' && { fullName }),
      language,
      name,
      ...(code !== undefined && { code })
    }
  }
}
