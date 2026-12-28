import { Prisma } from '../../generated/prisma/client.js'
import type { Database } from '../../database/index.js'
import type { RequestSecretRepository, StoredRequestSecret } from '../application/request-secret-repository.js'

/** The origins a row holds, or none for a row without them. */
function originsOf(value: Prisma.JsonValue | null): string[] | null {
  return Array.isArray(value) ? value.filter((origin): origin is string => typeof origin === 'string') : null
}

export class PrismaRequestSecretRepository implements RequestSecretRepository {
  constructor(private readonly database: Database) {}

  async save({ botId, name, record, hint, keyId, origins, at, ownerId }: StoredRequestSecret): Promise<boolean> {
    const copy = origins === null ? Prisma.DbNull : [...origins]
    return this.database.$transaction(async (transaction) => {
      // The bot may have been handed over since the owner was asked: a key of the former owner is never written into it
      if (ownerId !== undefined) {
        const live = await transaction.$queryRaw<{ id: string }[]>`
          select id from bots where id = ${botId}::uuid and user_id = ${ownerId}::uuid and deleted_at is null for update`
        if (live.length === 0) return false
      }
      await transaction.requestSecret.upsert({
        where: { botId_name: { botId, name } },
        create: { botId, name, record, hint, keyId, origins: copy, createdAt: at, updatedAt: at },
        update: { record, hint, keyId, origins: copy, updatedAt: at }
      })
      return true
    })
  }

  async recordOf(botId: string, name: string): Promise<string | null> {
    const row = await this.database.requestSecret.findUnique({ where: { botId_name: { botId, name } } })
    return row?.record ?? null
  }

  async delete(botId: string, name: string): Promise<void> {
    await this.database.requestSecret.deleteMany({ where: { botId, name } })
  }

  async ofBot(botId: string): Promise<StoredRequestSecret[]> {
    const rows = await this.database.requestSecret.findMany({ where: { botId }, orderBy: { name: 'asc' } })
    return rows.map(({ name, record, hint, keyId, origins, updatedAt }) => ({
      botId,
      name,
      record,
      hint,
      keyId,
      origins: originsOf(origins),
      at: updatedAt
    }))
  }

  async ofOtherKeys(keyId: string, limit: number): Promise<StoredRequestSecret[]> {
    const rows = await this.database.requestSecret.findMany({ where: { keyId: { not: keyId } }, take: limit })
    return rows.map(({ botId, name, record, hint, keyId: rowKeyId, origins, updatedAt }) => ({
      botId,
      name,
      record,
      hint,
      keyId: rowKeyId,
      origins: originsOf(origins),
      at: updatedAt
    }))
  }

  async replaceRecord({ botId, name, record, keyId }: StoredRequestSecret, previous: string): Promise<void> {
    // A rotation never moves updatedAt: the user's save is what the page shows
    await this.database.requestSecret.updateMany({ where: { botId, name, record: previous }, data: { record, keyId } })
  }

  async ofUnbound(limit: number): Promise<StoredRequestSecret[]> {
    const rows = await this.database.requestSecret.findMany({
      where: { origins: { equals: Prisma.DbNull } },
      take: limit
    })
    return rows.map(({ botId, name, record, hint, keyId, updatedAt }) => ({
      botId,
      name,
      record,
      hint,
      keyId,
      origins: null,
      at: updatedAt
    }))
  }

  async bind({ botId, name, record, keyId, origins }: StoredRequestSecret, previous: string): Promise<boolean> {
    const { count } = await this.database.requestSecret.updateMany({
      where: { botId, name, record: previous, origins: { equals: Prisma.DbNull } },
      data: { record, keyId, origins: origins === null ? Prisma.DbNull : [...origins] }
    })
    return count > 0
  }

  async ofBound(limit: number): Promise<StoredRequestSecret[]> {
    const rows = await this.database.requestSecret.findMany({
      where: { NOT: { origins: { equals: Prisma.DbNull } } },
      take: limit
    })
    return rows.map(({ botId, name, record, hint, keyId, origins, updatedAt }) => ({
      botId,
      name,
      record,
      hint,
      keyId,
      origins: originsOf(origins),
      at: updatedAt
    }))
  }

  async unbind({ botId, name, record, keyId }: StoredRequestSecret, previous: string): Promise<boolean> {
    const { count } = await this.database.requestSecret.updateMany({
      where: { botId, name, record: previous },
      data: { record, keyId, origins: Prisma.DbNull }
    })
    return count > 0
  }

  async newestSettingsOf(botId: string): Promise<unknown> {
    const bot = await this.database.bot.findUnique({ where: { id: botId }, select: { version: true } })
    if (bot === null) return null
    const row = await this.database.botVersion.findUnique({
      where: { botId_version: { botId, version: bot.version } },
      select: { configuration: true }
    })
    return row?.configuration ?? null
  }
}
