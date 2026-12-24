import type { ApiKeyProvider } from '@quaerentor/contracts'
import type { KeyOutReason, KeyPrices, KeyUse } from './service-key.js'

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
  /** Of `requests`, those of the bots of users on the service's keys (task 13.21); the rest are the test runs'. */
  readonly botRequests: number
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
  /**
   * Counts one request of the key in the period, unless the period's cap is reached: one statement, so that two never pass the cap. A counted
   * one is kept under its day too, with the use that asked (a test run's when none is named).
   */
  reserve(id: string, period: string, cap: number, day: string, use?: KeyUse): Promise<boolean>
  /** Adds what an answered request used to the period of the key, and to its day. */
  spent(id: string, period: string, used: Omit<KeyUsage, 'requests' | 'botRequests'>, day: string): Promise<void>
  usageOf(id: string, period: string): Promise<KeyUsage>
  /** The requests of each day from `since` on that the key was asked on, the oldest first. */
  daysOf(id: string, since: string): Promise<{ readonly day: string; readonly requests: number }[]>
  ofOtherKeyPairs(currentKeyId: string, batch: number): Promise<StoredServiceKey[]>
  /** Replaces the record of a key that still holds `previous`; a key changed or removed meanwhile is left as it is. */
  replaceRecord(id: string, record: string, keyId: string, previous: string): Promise<void>
}
