/** A destination's token as stored: the record of the envelope, never the token. */
export interface StoredToken {
  readonly botId: string
  readonly destinationId: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly at: Date
  /** The user's Telegram bot whose token this is a copy of (21.10); none for a token typed for this destination */
  readonly telegramBotId?: string
  /** The user who saves it, who must still own the bot when the row is written (it may have been handed over meanwhile, task 22.6) */
  readonly ownerId?: string
}

export interface DestinationTokenRepository {
  /** False when the bot is not the owner's any more (or is deleted): nothing is written. */
  save(token: StoredToken): Promise<boolean>
  /** False when there was none. */
  delete(botId: string, destinationId: string): Promise<boolean>
  /** The destinations whose token is a copy of this Telegram bot's. */
  copiesOf(telegramBotId: string): Promise<{ readonly botId: string; readonly destinationId: string }[]>
  /** Deletes every copy of this Telegram bot's token. */
  deleteCopies(telegramBotId: string): Promise<void>
  /** The record of a destination's token, or nothing when none is set. */
  recordOf(botId: string, destinationId: string): Promise<string | null>
  /** Up to `limit` tokens whose record is of another key pair than `keyId`. */
  ofOtherKeys(keyId: string, limit: number): Promise<StoredToken[]>
  /** Replaces a record only if it is still `previous`: a save meanwhile wins. */
  replaceRecord(token: StoredToken, previous: string): Promise<void>
}
