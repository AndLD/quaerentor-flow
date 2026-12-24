import type { ApiKeyState } from '@quaerentor/contracts'

/** A bot's own key of a provider as stored: the record of the envelope, never the key. */
export interface StoredBotApiKey {
  readonly botId: string
  readonly provider: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly state: ApiKeyState
  readonly at: Date
}

/** A bot's own key as a run opens it: its record and the name of the bot, which a failure of the key names. */
export interface OwnKeyRecord {
  readonly record: string
  readonly botName: string
}

export interface BotKeyRepository {
  /** The name of a bot of this user that is not deleted; nothing for any other bot. */
  nameOfOwnBot(userId: string, botId: string): Promise<string | null>
  /** Keeps the key only while the bot is still this user's and not deleted, which it checks and holds fixed while it writes; false when it is not. */
  save(userId: string, key: StoredBotApiKey): Promise<boolean>
  /** False when there was none. */
  delete(botId: string, provider: string): Promise<boolean>
  /** The bot's own keys, by provider. */
  list(botId: string): Promise<StoredBotApiKey[]>
  /** The bots of the user, not deleted, that have a key of their own, by name. */
  ofUser(userId: string): Promise<{ botId: string; name: string; providers: string[] }[]>
  recordOf(botId: string, provider: string): Promise<OwnKeyRecord | null>
  /** Sets the state of the key of this record; a key saved meanwhile is another record and keeps its own. */
  setState(botId: string, provider: string, record: string, state: ApiKeyState): Promise<void>
  /** Up to `limit` keys whose record is of another key pair than `keyId`. */
  ofOtherKeys(keyId: string, limit: number): Promise<StoredBotApiKey[]>
  /** Replaces a record only if it is still `previous`: a save meanwhile wins. */
  replaceRecord(key: StoredBotApiKey, previous: string): Promise<void>
}
