import type {
  RequestSecretRepository,
  StoredRequestSecret
} from '../../src/bots/application/request-secret-repository.js'

/** The store of the secrets of the data requests in memory, with the rules of its port. */
export class MemoryRequestSecrets implements RequestSecretRepository {
  readonly secrets = new Map<string, StoredRequestSecret>()

  save(secret: StoredRequestSecret): Promise<boolean> {
    this.secrets.set(`${secret.botId}/${secret.name}`, { ...secret, ownerId: undefined })
    return Promise.resolve(true)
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

  /** The settings that `newestSettingsOf` answers, by bot, for a test. */
  readonly settings = new Map<string, unknown>()

  ofUnbound(limit: number): Promise<StoredRequestSecret[]> {
    return Promise.resolve([...this.secrets.values()].filter((secret) => secret.origins === null).slice(0, limit))
  }

  ofBound(limit: number): Promise<StoredRequestSecret[]> {
    return Promise.resolve([...this.secrets.values()].filter((secret) => secret.origins !== null).slice(0, limit))
  }

  bind(secret: StoredRequestSecret, previous: string): Promise<boolean> {
    const key = `${secret.botId}/${secret.name}`
    const held = this.secrets.get(key)
    if (held?.record !== previous || held.origins !== null) return Promise.resolve(false)
    this.secrets.set(key, secret)
    return Promise.resolve(true)
  }

  unbind(secret: StoredRequestSecret, previous: string): Promise<boolean> {
    const key = `${secret.botId}/${secret.name}`
    if (this.secrets.get(key)?.record !== previous) return Promise.resolve(false)
    this.secrets.set(key, secret)
    return Promise.resolve(true)
  }

  newestSettingsOf(botId: string): Promise<unknown> {
    return Promise.resolve(this.settings.get(botId) ?? null)
  }
}
