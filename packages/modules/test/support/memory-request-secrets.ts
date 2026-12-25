import type {
  RequestSecretRepository,
  StoredRequestSecret
} from '../../src/bots/application/request-secret-repository.js'

/** The store of the secrets of the data requests in memory, with the rules of its port. */
export class MemoryRequestSecrets implements RequestSecretRepository {
  readonly secrets = new Map<string, StoredRequestSecret>()

  save(secret: StoredRequestSecret): Promise<void> {
    this.secrets.set(`${secret.botId}/${secret.name}`, secret)
    return Promise.resolve()
  }

  recordOf(botId: string, name: string): Promise<string | null> {
    return Promise.resolve(this.secrets.get(`${botId}/${name}`)?.record ?? null)
  }

  delete(botId: string, name: string): Promise<void> {
    this.secrets.delete(`${botId}/${name}`)
    return Promise.resolve()
  }

  ofBot(botId: string): Promise<StoredRequestSecret[]> {
    return Promise.resolve([...this.secrets.values()].filter((secret) => secret.botId === botId))
  }

  ofOtherKeys(keyId: string, limit: number): Promise<StoredRequestSecret[]> {
    return Promise.resolve([...this.secrets.values()].filter((secret) => secret.keyId !== keyId).slice(0, limit))
  }

  replaceRecord(secret: StoredRequestSecret, previous: string): Promise<void> {
    const key = `${secret.botId}/${secret.name}`
    if (this.secrets.get(key)?.record === previous) this.secrets.set(key, secret)
    return Promise.resolve()
  }
}
