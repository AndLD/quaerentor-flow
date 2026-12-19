import type { ApiKeyState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { ApiKeyRepository, StoredApiKey } from '../application/api-key-repository.js'

interface KeyRow {
  readonly userId: string
  readonly provider: string
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly state: string
  readonly updatedAt: Date
}

const storedOf = ({ userId, provider, record, hint, keyId, state, updatedAt }: KeyRow): StoredApiKey => ({
  userId,
  provider,
  record,
  hint,
  keyId,
  state: state as ApiKeyState,
  at: updatedAt
})

export class PrismaApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly database: Database) {}

  async save({ userId, provider, record, hint, keyId, state, at }: StoredApiKey): Promise<void> {
    await this.database.userApiKey.upsert({
      where: { userId_provider: { userId, provider } },
      create: { userId, provider, record, hint, keyId, state, createdAt: at, updatedAt: at },
      update: { record, hint, keyId, state, updatedAt: at }
    })
  }

  async delete(userId: string, provider: string): Promise<boolean> {
    const { count } = await this.database.userApiKey.deleteMany({ where: { userId, provider } })
    return count === 1
  }

  async list(userId: string): Promise<StoredApiKey[]> {
    const rows = await this.database.userApiKey.findMany({ where: { userId }, orderBy: { provider: 'asc' } })
    return rows.map(storedOf)
  }

  async recordOf(userId: string, provider: string): Promise<string | null> {
    const row = await this.database.userApiKey.findUnique({ where: { userId_provider: { userId, provider } } })
    return row?.record ?? null
  }

  async setState(userId: string, provider: string, record: string, state: ApiKeyState): Promise<void> {
    await this.database.userApiKey.updateMany({ where: { userId, provider, record }, data: { state } })
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<StoredApiKey[]> {
    const rows = await this.database.userApiKey.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(storedOf)
  }

  async replaceRecord({ userId, provider, record, keyId }: StoredApiKey, previous: string): Promise<void> {
    await this.database.userApiKey.updateMany({
      where: { userId, provider, record: previous },
      data: { record, keyId }
    })
  }
}
