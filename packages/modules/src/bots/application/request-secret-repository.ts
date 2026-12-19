/** A secret header of a data request as it is stored: sealed, with its hint and the key pair that sealed it. */
export interface StoredRequestSecret {
  readonly botId: string
  /** `<item>/<request>/<header>` */
  readonly name: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly at: Date
}

/** The store of the secret headers of the bots' data requests. */
export interface RequestSecretRepository {
  save(secret: StoredRequestSecret): Promise<void>
  recordOf(botId: string, name: string): Promise<string | null>
  ofBot(botId: string): Promise<StoredRequestSecret[]>
  ofOtherKeys(keyId: string, limit: number): Promise<StoredRequestSecret[]>
  /** Replaces a record only while it is still `previous`, so a save made meanwhile is kept. */
  replaceRecord(secret: StoredRequestSecret, previous: string): Promise<void>
}
