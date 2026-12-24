import type { ApiKeyState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { BotKeyRepository, OwnKeyRecord, StoredBotApiKey } from '../application/bot-key-repository.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface KeyRow {
  readonly botId: string
  readonly provider: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly state: string
  readonly updatedAt: Date
}

const storedOf = ({ botId, provider, record, hint, keyId, state, updatedAt }: KeyRow): StoredBotApiKey => ({
  botId,
  provider,
  record,
  hint,
  keyId,
  state: state as ApiKeyState,
  at: updatedAt
})

export class PrismaBotKeyRepository implements BotKeyRepository {
  constructor(private readonly database: Database) {}

  async nameOfOwnBot(userId: string, botId: string): Promise<string | null> {
    // A path that is no id names no bot, and the store would refuse to read it as one
    if (!UUID.test(botId)) return null
    const bot = await this.database.bot.findFirst({
      where: { id: botId, userId, deletedAt: null },
      select: { name: true }
    })
    return bot?.name ?? null
  }

  async save(userId: string, { botId, provider, record, hint, keyId, state, at }: StoredBotApiKey): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      // The check of the provider took time: the bot may have been deleted since, and a deleted bot keeps no key
      const live = await transaction.$queryRaw<{ id: string }[]>`
        select id from bots where id = ${botId}::uuid and user_id = ${userId}::uuid and deleted_at is null for update`
      if (live.length === 0) return false
      await transaction.botApiKey.upsert({
        where: { botId_provider: { botId, provider } },
        create: { botId, provider, record, hint, keyId, state, createdAt: at, updatedAt: at },
        update: { record, hint, keyId, state, updatedAt: at }
      })
      return true
    })
  }

  async delete(botId: string, provider: string): Promise<boolean> {
    const { count } = await this.database.botApiKey.deleteMany({ where: { botId, provider } })
    return count === 1
  }

  async list(botId: string): Promise<StoredBotApiKey[]> {
    const rows = await this.database.botApiKey.findMany({ where: { botId }, orderBy: { provider: 'asc' } })
    return rows.map(storedOf)
  }

  async ofUser(userId: string): Promise<{ botId: string; name: string; providers: string[] }[]> {
    const bots = await this.database.bot.findMany({
      where: { userId, deletedAt: null, apiKeys: { some: {} } },
      select: { id: true, name: true, apiKeys: { select: { provider: true }, orderBy: { provider: 'asc' } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }]
    })
    return bots.map(({ id, name, apiKeys }) => ({
      botId: id,
      name,
      providers: apiKeys.map(({ provider }) => provider)
    }))
  }

  async recordOf(botId: string, provider: string): Promise<OwnKeyRecord | null> {
    const row = await this.database.botApiKey.findUnique({
      where: { botId_provider: { botId, provider } },
      select: { record: true, bot: { select: { name: true } } }
    })
    return row === null ? null : { record: row.record, botName: row.bot.name }
  }

  async setState(botId: string, provider: string, record: string, state: ApiKeyState): Promise<void> {
    await this.database.botApiKey.updateMany({ where: { botId, provider, record }, data: { state } })
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<StoredBotApiKey[]> {
    const rows = await this.database.botApiKey.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(storedOf)
  }

  async replaceRecord({ botId, provider, record, keyId }: StoredBotApiKey, previous: string): Promise<void> {
    await this.database.botApiKey.updateMany({ where: { botId, provider, record: previous }, data: { record, keyId } })
  }
}
