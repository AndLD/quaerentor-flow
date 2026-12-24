import { BOT_LANGUAGE, type BotLanguage } from '@quaerentor/contracts'
import { z } from 'zod'

// What Telegram tells a user's Telegram bot while a channel is connected by it: a message of the user's private chat with it, and the chats
// the bot is added to.

const user = z.object({ id: z.number().int(), language_code: z.string().optional() })
const chat = z.object({ id: z.number().int(), type: z.string() })

const update = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      date: z.number(),
      chat,
      from: user.optional(),
      chat_shared: z.object({ request_id: z.number().int(), chat_id: z.number().int() }).optional()
    })
    .optional(),
  my_chat_member: z
    .object({
      date: z.number(),
      chat,
      from: user,
      new_chat_member: z.object({
        status: z.string(),
        can_post_messages: z.boolean().optional(),
        can_delete_messages: z.boolean().optional()
      })
    })
    .optional()
})

/** The language of the bot's replies: Ukrainian or Russian for a person whose Telegram is in it, else English. */
export type ReplyLanguage = BotLanguage

export type BotUpdate =
  | {
      readonly kind: 'message'
      readonly fromId: string
      readonly language: ReplyLanguage
      /** The chat the user chose by the bot's button */
      readonly shared?: { readonly requestId: number; readonly chatId: string; readonly at: Date }
    }
  | {
      readonly kind: 'membership'
      readonly fromId: string
      readonly chatId: string
      readonly chatType: string
      readonly status: string
      readonly canPost: boolean
      readonly canDelete: boolean
      readonly at: Date
    }

const languageOf = (code: string | undefined): ReplyLanguage => {
  if (code?.startsWith(BOT_LANGUAGE.Ukrainian) === true) return BOT_LANGUAGE.Ukrainian
  return code?.startsWith(BOT_LANGUAGE.Russian) === true ? BOT_LANGUAGE.Russian : BOT_LANGUAGE.English
}
const timeOf = (seconds: number): Date => new Date(seconds * 1000)

/** The update's id, to confirm it, and what it says; nothing for what the connecting does not read. */
export function botUpdateOf(payload: unknown): { readonly id?: number; readonly said?: BotUpdate } {
  const parsed = update.safeParse(payload)
  if (!parsed.success) {
    const id = z.object({ update_id: z.number().int() }).safeParse(payload)
    return id.success ? { id: id.data.update_id } : {}
  }
  const { update_id: id, message, my_chat_member: member } = parsed.data
  if (member !== undefined) {
    const { status, can_post_messages: post, can_delete_messages: remove } = member.new_chat_member
    return {
      id,
      said: {
        kind: 'membership',
        fromId: String(member.from.id),
        chatId: String(member.chat.id),
        chatType: member.chat.type,
        status,
        canPost: post === true,
        canDelete: remove === true,
        at: timeOf(member.date)
      }
    }
  }
  if (message?.from === undefined || message.chat.type !== 'private') return { id }
  const shared = message.chat_shared
  return {
    id,
    said: {
      kind: 'message',
      fromId: String(message.from.id),
      language: languageOf(message.from.language_code),
      ...(shared && {
        shared: { requestId: shared.request_id, chatId: String(shared.chat_id), at: timeOf(message.date) }
      })
    }
  }
}
