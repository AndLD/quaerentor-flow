// The address of a destination on Telegram (issue I-100), written as 0.1.0 writes it: a channel or a group by its `@username` or its `-100…`
// id, and one topic of a forum group after a slash (`-1001234567890/42`, the shape of Telegram's message links). Two topics of one group are
// two addresses, so two channels.

/** The General topic (1) is the group itself, written without a topic: Telegram refuses a message that names it. */
export const TELEGRAM_ADDRESS = /^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,})(\/([2-9]|[1-9]\d{1,9}))?$/

export interface TelegramTarget {
  /** The `chat_id` of the Bot API: the `@username` or the `-100…` id. */
  readonly chat: string
  /** The `message_thread_id` of the Bot API: the topic of a forum group; none for a channel and for a group as a whole. */
  readonly topic?: number
}

/** The chat and the topic that an address names. */
export function telegramTargetOf(address: string): TelegramTarget {
  const separator = address.indexOf('/')
  return separator < 0
    ? { chat: address }
    : { chat: address.slice(0, separator), topic: Number(address.slice(separator + 1)) }
}
