import type { Database } from '../../database/index.js'
import type { RequestSecretRepository, StoredRequestSecret } from '../application/request-secret-repository.js'

export class PrismaRequestSecretRepository implements RequestSecretRepository {
  constructor(private readonly database: Database) {}

  async save({ botId, name, record, hint, keyId, at }: StoredRequestSecret): Promise<void> {
    await this.database.requestSecret.upsert({
      where: { botId_name: { botId, name } },
      create: { botId, name, record, hint, keyId, createdAt: at, updatedAt: at },
      update: { record, hint, keyId, updatedAt: at }
    })
  }

  async recordOf(botId: string, name: string): Promise<string | null> {
    const row = await this.database.requestSecret.findUnique({ where: { botId_name: { botId, name } } })
    return row?.record ?? null
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<StoredRequestSecret[]> {
    const rows = await this.database.requestSecret.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(({ botId, name, record, hint, keyId: rowKeyId, updatedAt }) => ({
      botId,
      name,
      record,
      hint,
      keyId: rowKeyId,
      at: updatedAt
    }))
  }

  async replaceRecord({ botId, name, record, keyId }: StoredRequestSecret, previous: string): Promise<void> {
    // A rotation never moves updatedAt: the user's save is what the page shows
    await this.database.requestSecret.updateMany({ where: { botId, name, record: previous }, data: { record, keyId } })
  }
}
