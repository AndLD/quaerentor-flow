import { type ApiKeyProvider, type ApiKeyState } from '@quaerentor/contracts'
import {
  type Clock,
  failed,
  hintOf,
  type Result,
  type SecretCipher,
  type SecretEncrypter,
  type SecretPlace,
  succeeded
} from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyCheck } from './api-key-check.js'
import type { ApiKeyRepository } from './api-key-repository.js'

/** Where a user's key of a provider is kept: a record opens only there (record 0008). */
export const apiKeyPlace = (userId: string, provider: string): SecretPlace => ({
  table: 'user_api_keys',
  rowId: `${userId}/${provider}`,
  field: 'key'
})

/** A key that is set: its hint and what is known of it, never the key. */
export interface ApiKeyStatus {
  readonly provider: ApiKeyProvider
  readonly hint: string
  readonly state: ApiKeyState
  readonly updatedAt: Date
}

/** Why a key was not saved. */
export const API_KEY_FAILURE = {
  /** The API has no key pair of the secrets configured. */
  NotConfigured: 'not-configured',
  Refused: API_KEY_VERDICT.Refused,
  Unavailable: API_KEY_VERDICT.Unavailable
} as const
export type ApiKeyFailure = (typeof API_KEY_FAILURE)[keyof typeof API_KEY_FAILURE]

/** The token of `ApiKeys` among the providers. */
export const API_KEYS = Symbol('ApiKeys')

/** The API's side of a user's keys (Q10): checked with their provider, encrypted with the public key, answered by their hints only. */
export class ApiKeys {
  constructor(
    private readonly repository: ApiKeyRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: ApiKeyCheck,
    private readonly clock: Clock
  ) {}

  /** The status of the saved key: a key whose quota is used up is the user's too, and is saved with that state. */
  async save(userId: string, provider: ApiKeyProvider, key: string): Promise<Result<ApiKeyStatus, ApiKeyFailure>> {
    if (this.encrypter === null) return failed(API_KEY_FAILURE.NotConfigured)
    const verdict = await this.check.verdictOf(provider, key)
    if (verdict === API_KEY_VERDICT.Refused || verdict === API_KEY_VERDICT.Unavailable) return failed(verdict)
    const record = this.encrypter.encrypt(key, apiKeyPlace(userId, provider))
    const status = { provider, hint: hintOf(key), state: verdict, updatedAt: this.clock.now() }
    await this.repository.save({
      userId,
      provider,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      state: status.state,
      at: status.updatedAt
    })
    return succeeded(status)
  }

  delete(userId: string, provider: ApiKeyProvider): Promise<boolean> {
    return this.repository.delete(userId, provider)
  }

  async list(userId: string): Promise<ApiKeyStatus[]> {
    const keys = await this.repository.list(userId)
    return keys.map(({ provider, hint, state, at }) => ({
      provider: provider as ApiKeyProvider,
      hint,
      state,
      updatedAt: at
    }))
  }
}

/** What a request with a user's key told of it. */
export type KeyFinding = (state: ApiKeyState) => Promise<void>

/** A key opened for a run. */
export interface OpenedKey {
  readonly key: string
  readonly found: KeyFinding
}

/** The token of `UserKeys` among the providers. */
export const USER_KEYS = Symbol('UserKeys')

/** The runner's side of the users' keys: opened just before the call that needs one, and moved to the current key pair by a rotation. */
export class UserKeys {
  constructor(
    private readonly repository: ApiKeyRepository,
    private readonly cipher: SecretCipher
  ) {}

  /** A user's key of a provider, or nothing when they saved none. */
  async keyOf(userId: string, provider: ApiKeyProvider): Promise<string | null> {
    return (await this.open(userId, provider))?.key ?? null
  }

  /** A user's key of a provider with the way to keep what a run finds of it, or nothing when they saved none. */
  async open(userId: string, provider: ApiKeyProvider): Promise<OpenedKey | null> {
    const record = await this.repository.recordOf(userId, provider)
    if (record === null) return null
    let known: ApiKeyState | undefined
    return {
      key: this.cipher.decrypt(record, apiKeyPlace(userId, provider)),
      // Each request with the key tells its state: only a change is written
      found: async (state) => {
        if (state === known) return
        known = state
        await this.repository.setState(userId, provider, record, state)
      }
    }
  }

  /** Re-encrypts up to `batch` keys of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    const keys = await this.repository.ofOtherKeys(currentKeyId, batch)
    for (const key of keys) {
      const place = apiKeyPlace(key.userId, key.provider)
      const record = this.cipher.encrypt(this.cipher.decrypt(key.record, place), place)
      await this.repository.replaceRecord({ ...key, record, keyId: this.cipher.keyIdOf(record) }, key.record)
    }
    return keys.length
  }
}
