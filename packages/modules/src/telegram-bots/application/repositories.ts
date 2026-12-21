import type { ConnectionRecord, UserBotRecord } from './records.js'

export interface UserBotRepository {
  list(userId: string): Promise<UserBotRecord[]>
  find(userId: string, id: string): Promise<UserBotRecord | null>
  /** Every user's record of one Telegram bot. */
  ofTelegramBot(telegramBotId: string): Promise<UserBotRecord[]>
  /** Keeps the record in place of the user's earlier one of the same Telegram bot, whose id stays. */
  save(bot: UserBotRecord): Promise<void>
  delete(id: string): Promise<void>
  /** The records of one kind, of every user. */
  ofKind(kind: UserBotRecord['kind']): Promise<UserBotRecord[]>
  /** Up to `limit` records whose token is of another key pair than `keyId`. */
  ofOtherKeys(keyId: string, limit: number): Promise<UserBotRecord[]>
  /** Replaces a record only if it is still `previous`: a new token meanwhile wins. */
  replaceRecord(id: string, record: string, keyId: string, previous: string): Promise<void>
}

export interface ConnectionRepository {
  ofBot(botId: string): Promise<ConnectionRecord | null>
  /** Puts the connecting in place of the bot's earlier one, and ends the other waits of the same Telegram bot. */
  start(connection: ConnectionRecord): Promise<void>
  /** Keeps the connecting's new state, unless another wait has taken its place meanwhile; false then. */
  update(connection: ConnectionRecord): Promise<boolean>
  /** The connectings that wait for the runner at `now`: waiting and confirmed ones. */
  pending(now: Date): Promise<ConnectionRecord[]>
  delete(botId: string): Promise<boolean>
}
