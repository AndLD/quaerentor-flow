/** A Telegram bot, as Telegram knows it. */
export interface TelegramBot {
  readonly id: number
  readonly username: string | null
}

/** A chat, as Telegram knows it: one id, whether it was asked by its id or by its public name. */
export interface TelegramChat {
  readonly id: number
  readonly title: string | null
  /** The public name; none for a private chat. */
  readonly username: string | null
  /** A group, where an administrator has no separate right to post; a channel otherwise. */
  readonly group: boolean
  /** Whether the chat is a group with topics. */
  readonly forum: boolean
}

/** What a bot may do in a chat. */
export interface ChatRights {
  readonly post: boolean
  readonly remove: boolean
}

/** What the copy asks Telegram, with a bot's own token; it reads only, and posts nothing. */
export interface ChatDirectory {
  bot(token: string): Promise<TelegramBot>
  chat(token: string, chat: string): Promise<TelegramChat>
  rights(token: string, chatId: number, botId: number): Promise<ChatRights>
}
