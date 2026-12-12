/** A destination's token as stored: the record of the envelope, never the token. */
export interface StoredToken {
  readonly botId: string
  readonly destinationId: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly at: Date
}

export interface DestinationTokenRepository {
  save(token: StoredToken): Promise<void>
  /** False when there was none. */
  delete(botId: string, destinationId: string): Promise<boolean>
  /** The record of a destination's token, or nothing when none is set. */
  recordOf(botId: string, destinationId: string): Promise<string | null>
  /** Up to `limit` tokens whose record is of another key pair than `keyId`. */
  ofOtherKeys(keyId: string, limit: number): Promise<StoredToken[]>
  /** Replaces a record only if it is still `previous`: a save meanwhile wins. */
  replaceRecord(token: StoredToken, previous: string): Promise<void>
}
