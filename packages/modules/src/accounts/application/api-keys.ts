import type { ApiKeyProvider } from '@quaerentor/contracts'
import { type Clock, hintOf, type SecretCipher, type SecretEncrypter, type SecretPlace } from '@quaerentor/kernel'
import type { ApiKeyRepository } from './api-key-repository.js'

/** Where a user's key of a provider is kept: a record opens only there (record 0008). */
export const apiKeyPlace = (userId: string, provider: string): SecretPlace => ({
  table: 'user_api_keys',
  rowId: `${userId}/${provider}`,
  field: 'key'
})

/** A key that is set: its hint, never the key. */
export interface ApiKeyStatus {
  readonly provider: ApiKeyProvider
  readonly hint: string
  readonly updatedAt: Date
}

/** The token of `ApiKeys` among the providers. */
export const API_KEYS = Symbol('ApiKeys')

/** The API's side of a user's keys (Q10): encrypted with the public key, answered by their hints only. The check with the provider is 12.13's. */
export class ApiKeys {
  constructor(
    private readonly repository: ApiKeyRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly clock: Clock
  ) {}

  /** The status of the saved key, or nothing when no key pair of the secrets is configured. */
  async save(userId: string, provider: ApiKeyProvider, key: string): Promise<ApiKeyStatus | null> {
    if (this.encrypter === null) return null
    const record = this.encrypter.encrypt(key, apiKeyPlace(userId, provider))
    const status = { provider, hint: hintOf(key), updatedAt: this.clock.now() }
    await this.repository.save({
      userId,
      provider,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      at: status.updatedAt
    })
    return status
  }

  delete(userId: string, provider: ApiKeyProvider): Promise<boolean> {
    return this.repository.delete(userId, provider)
  }

  async list(userId: string): Promise<ApiKeyStatus[]> {
    const keys = await this.repository.list(userId)
    return keys.map(({ provider, hint, at }) => ({ provider: provider as ApiKeyProvider, hint, updatedAt: at }))
  }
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
    const record = await this.repository.recordOf(userId, provider)
    return record === null ? null : this.cipher.decrypt(record, apiKeyPlace(userId, provider))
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
