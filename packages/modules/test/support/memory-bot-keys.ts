import type { ApiKeyState } from '@quaerentor/contracts'
import type {
  BotKeyRepository,
  OwnKeyRecord,
  StoredBotApiKey
} from '../../src/accounts/application/bot-key-repository.js'

/** The bots' own keys in memory, with the rules of their port; `bots` says which bot is whose and what it is called. */
export class MemoryBotKeys implements BotKeyRepository {
  readonly keys = new Map<string, StoredBotApiKey>()

  constructor(readonly bots = new Map<string, { userId: string; name: string }>()) {}

  nameOfOwnBot(userId: string, botId: string): Promise<string | null> {
    const bot = this.bots.get(botId)
    return Promise.resolve(bot?.userId === userId ? bot.name : null)
  }

  save(userId: string, key: StoredBotApiKey): Promise<boolean> {
    if (this.bots.get(key.botId)?.userId !== userId) return Promise.resolve(false)
    this.keys.set(`${key.botId}/${key.provider}`, key)
    return Promise.resolve(true)
  }

  delete(botId: string, provider: string): Promise<boolean> {
    return Promise.resolve(this.keys.delete(`${botId}/${provider}`))
  }

  list(botId: string): Promise<StoredBotApiKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => key.botId === botId))
  }

  ofUser(userId: string): Promise<{ botId: string; name: string; providers: string[] }[]> {
    return Promise.resolve(
      [...this.bots]
        .filter(([, bot]) => bot.userId === userId)
        .map(([botId, bot]) => ({
          botId,
          name: bot.name,
          providers: [...this.keys.values()].filter((key) => key.botId === botId).map(({ provider }) => provider)
        }))
        .filter(({ providers }) => providers.length > 0)
    )
  }

  recordOf(botId: string, provider: string): Promise<OwnKeyRecord | null> {
    const key = this.keys.get(`${botId}/${provider}`)
    const bot = this.bots.get(botId)
    return Promise.resolve(key === undefined ? null : { record: key.record, botName: bot?.name ?? botId })
  }

  setState(botId: string, provider: string, record: string, state: ApiKeyState): Promise<void> {
    const key = this.keys.get(`${botId}/${provider}`)
    if (key?.record === record) this.keys.set(`${botId}/${provider}`, { ...key, state })
    return Promise.resolve()
  }

  ofOtherKeys(keyId: string, limit: number): Promise<StoredBotApiKey[]> {
    return Promise.resolve([...this.keys.values()].filter((key) => key.keyId !== keyId).slice(0, limit))
  }

  replaceRecord(key: StoredBotApiKey, previous: string): Promise<void> {
    if (this.keys.get(`${key.botId}/${key.provider}`)?.record === previous)
      this.keys.set(`${key.botId}/${key.provider}`, key)
    return Promise.resolve()
  }
}
