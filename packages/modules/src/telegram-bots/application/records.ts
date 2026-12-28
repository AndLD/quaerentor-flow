import type { ConnectionProblem, ConnectionState, TelegramBotKind } from '@quaerentor/contracts'

/** A Telegram bot of a user as stored: its token is an envelope's record (record 0008), never the token. */
export interface UserBotRecord {
  readonly id: string
  readonly userId: string
  readonly telegramBotId: string
  /** The Telegram account that owns a managed bot; none for a pasted one */
  readonly ownerId?: string
  /** Without the `@` */
  readonly username: string
  readonly name: string
  readonly kind: TelegramBotKind
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** A channel as Telegram tells of it. */
export interface FoundChannel {
  readonly chatId: string
  readonly title: string
  /** Without the `@` */
  readonly username?: string
  /** A data URL */
  readonly photo?: string
}

/** The connecting of a channel to a bot of the service. */
export interface ConnectionRecord {
  readonly botId: string
  /** The owner of the bot. */
  readonly userId: string
  /** The manager who connects the channel to the bot of the owner, with their own joined Telegram account (task I-233); none when the owner does. */
  readonly byUserId?: string
  readonly userBotId: string
  /** The joined Telegram account, of the manager or else the owner, whose doings alone count */
  readonly telegramUserId: string
  readonly state: ConnectionState
  readonly problem?: ConnectionProblem
  /** Which button of this wait a shared chat answers */
  readonly requestId: number
  readonly channel?: FoundChannel
  readonly sharedWith: readonly string[]
  readonly createdAt: Date
  readonly expiresAt: Date
}
