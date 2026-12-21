import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { KeyOutReason, KeyPrices } from '../domain/service-key.js'

/** A key as it is stored: never the key itself. */
export interface StoredServiceKey {
  readonly id: string
  readonly provider: ApiKeyProvider
  readonly label: string
  /** The envelope of record 0008 */
  readonly record: string
  readonly hint: string
  /** A digest of the key, by which the same key is not added twice */
  readonly fingerprint: string
  readonly keyId: string
  /** The most requests in the provider's period */
  readonly cap: number
  readonly prices: KeyPrices
  /** Why it is out of use and the period it was taken out in */
  readonly out?: { readonly reason: KeyOutReason; readonly period: string }
  readonly createdAt: Date
}

/** What a key was asked in one period. */
export interface KeyUsage {
  readonly requests: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly costMicros: number
}

export interface ServiceKeyRepository {
  add(key: StoredServiceKey): Promise<void>
  /** Every key, or those of a provider, the oldest first. */
  list(provider?: ApiKeyProvider): Promise<StoredServiceKey[]>
  /** False when no key has the id. */
  remove(id: string): Promise<boolean>
  takeOut(id: string, reason: KeyOutReason, period: string): Promise<void>
  /** False when no key has the id. */
  putBack(id: string): Promise<boolean>
  /** Counts one request of the key in the period, unless the period's cap is reached: one statement, so that two never pass the cap. */
  reserve(id: string, period: string, cap: number): Promise<boolean>
  /** Adds what an answered request used to the period of the key. */
  spent(id: string, period: string, used: Omit<KeyUsage, 'requests'>): Promise<void>
  usageOf(id: string, period: string): Promise<KeyUsage>
  ofOtherKeyPairs(currentKeyId: string, batch: number): Promise<StoredServiceKey[]>
  replaceRecord(id: string, record: string, keyId: string): Promise<void>
}
