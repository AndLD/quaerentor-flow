import type { ApiKeyState } from '@quaerentor/contracts'
import type { ApiKeyRepository, StoredApiKey } from '../../src/accounts/application/api-key-repository.js'

/** The users' keys in memory, with the rules of their port. */
export class MemoryKeys implements ApiKeyRepository {
  readonly keys = new Map<string, StoredApiKey>()

  save(key: StoredApiKey): Promise<void> {
    this.keys.set(`${key.userId}/${key.provider}`, key)
    return Promise.resolve()
  }

  delete(userId: string, provider: string): Promise<boolean> {
    return Promise.resolve(this.keys.delete(`${userId}/${provider}`))
  }

  list(userId: string): Promise<StoredApiKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => key.userId === userId))
  }

  recordOf(userId: string, provider: string): Promise<string | null> {
    return Promise.resolve(this.keys.get(`${userId}/${provider}`)?.record ?? null)
  }

  setState(userId: string, provider: string, record: string, state: ApiKeyState): Promise<void> {
    const key = this.keys.get(`${userId}/${provider}`)
    if (key?.record === record) this.keys.set(`${userId}/${provider}`, { ...key, state })
    return Promise.resolve()
  }

  ofOtherKeys(keyId: string, limit: number): Promise<StoredApiKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => key.keyId !== keyId).slice(0, limit))
  }

  replaceRecord(key: StoredApiKey, previous: string): Promise<void> {
    if (this.keys.get(`${key.userId}/${key.provider}`)?.record === previous)
      this.keys.set(`${key.userId}/${key.provider}`, key)
    return Promise.resolve()
  }
}
