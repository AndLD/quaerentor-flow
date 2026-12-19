import type { ApiKeyState } from '@quaerentor/contracts'

/** A user's key of a provider as stored: the record of the envelope, never the key. */
export interface StoredApiKey {
  readonly userId: string
  readonly provider: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly state: ApiKeyState
  readonly at: Date
}

export interface ApiKeyRepository {
  save(key: StoredApiKey): Promise<void>
  /** False when there was none. */
  delete(userId: string, provider: string): Promise<boolean>
  /** The user's keys, by provider. */
  list(userId: string): Promise<StoredApiKey[]>
  recordOf(userId: string, provider: string): Promise<string | null>
  /** Sets the state of the key of this record; a key saved meanwhile is another record and keeps its own. */
  setState(userId: string, provider: string, record: string, state: ApiKeyState): Promise<void>
  /** Up to `limit` keys whose record is of another key pair than `keyId`. */
  ofOtherKeys(keyId: string, limit: number): Promise<StoredApiKey[]>
  /** Replaces a record only if it is still `previous`: a save meanwhile wins. */
  replaceRecord(key: StoredApiKey, previous: string): Promise<void>
}
