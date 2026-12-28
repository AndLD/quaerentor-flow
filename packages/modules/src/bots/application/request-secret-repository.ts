/** A secret of a bot's data requests as it is stored: sealed, with its hint and the key pair that sealed it. */
export interface StoredRequestSecret {
  readonly botId: string
  /** The name a request writes as `{secret:NAME}`. */
  readonly name: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  /** A copy of the origins the record seals, for the API, which cannot open it; none for a secret kept before they were (22.2). */
  readonly origins: readonly string[] | null
  readonly at: Date
  /** The user who saves it, who must still own the bot when the row is written (it may have been handed over meanwhile, task 22.6). */
  readonly ownerId?: string
}

/** The store of the secrets of the bots' data requests. */
export interface RequestSecretRepository {
  /** False when the bot is not the owner's any more (or is deleted): nothing is written. */
  save(secret: StoredRequestSecret): Promise<boolean>
  recordOf(botId: string, name: string): Promise<string | null>
  delete(botId: string, name: string): Promise<void>
  ofBot(botId: string): Promise<StoredRequestSecret[]>
  ofOtherKeys(keyId: string, limit: number): Promise<StoredRequestSecret[]>
  /** Replaces a record only while it is still `previous`, so a save made meanwhile is kept. */
  replaceRecord(secret: StoredRequestSecret, previous: string): Promise<void>
  /** Up to `limit` secrets that have no origins yet, which the runner binds (22.2). */
  ofUnbound(limit: number): Promise<StoredRequestSecret[]>
  /** Puts the sealed origins in a record, only while it is still `previous` and has none: a save made meanwhile gave it its own, and is kept. */
  bind(secret: StoredRequestSecret, previous: string): Promise<boolean>
  /** Up to `limit` secrets that have origins, which the way back takes away (22.2). */
  ofBound(limit: number): Promise<StoredRequestSecret[]>
  /** Puts a record back with no origins, only while it is still `previous`. */
  unbind(secret: StoredRequestSecret, previous: string): Promise<boolean>
  /** The settings of the newest version of a bot, as the store holds them, or nothing for a bot that is gone. */
  newestSettingsOf(botId: string): Promise<unknown>
}
