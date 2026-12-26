import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { type BotConfiguration, VERSION_AUTHOR } from '@quaerentor/contracts'
import { reconcileSources } from '../../bot-versions/index.js'
import { LIBRARY_VISIBILITY, type LibraryKind } from '@quaerentor/kernel'
import {
  keyOfAddress,
  type LibraryAddress,
  type MigrationRows,
  type MigrationStore,
  type MigrationTable
} from '../application/migration-rows.js'
import type { CopyStore } from '../application/copy-store.js'

const json = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue

/** The tables of the move in PostgreSQL: it reads which rows exist by their keys, and adds the others, skipping a row that appeared meanwhile. */
export class PrismaMigrationStore implements MigrationStore, CopyStore {
  constructor(private readonly database: Database) {}

  async superAdmins(): Promise<readonly string[]> {
    const holders = await this.database.userRole.findMany({
      where: { role: { builtIn: true } },
      select: { userId: true }
    })
    return holders.map(({ userId }) => userId)
  }

  async userExists(userId: string): Promise<boolean> {
    return (await this.database.user.count({ where: { id: userId } })) > 0
  }

  async destinationOf(botId: string): Promise<{ channel: string; tokenHint: string | null } | null> {
    const version = await this.database.botVersion.findFirst({
      where: { botId },
      orderBy: { version: 'desc' },
      select: { configuration: true }
    })
    if (version === null) return null
    const [destination] = (version.configuration as unknown as BotConfiguration).destinations
    if (destination === undefined) return null
    const secret = await this.database.botSecret.findUnique({
      where: { botId_destinationId: { botId, destinationId: destination.id } },
      select: { hint: true }
    })
    return { channel: destination.channel, tokenHint: secret?.hint ?? null }
  }

  async apiKeyHints(userId: string): Promise<ReadonlyMap<string, string>> {
    const keys = await this.database.userApiKey.findMany({
      where: { userId },
      select: { provider: true, hint: true }
    })
    return new Map(keys.map(({ provider, hint }) => [provider, hint]))
  }

  async existing(table: MigrationTable, keys: readonly string[]): Promise<ReadonlySet<string>> {
    if (keys.length === 0) return new Set()
    const parts = keys.map((key) => key.split('/'))
    const ids = parts.map(([id]) => String(id))
    const { database } = this
    switch (table) {
      case 'users':
        return keysOf(
          await database.user.findMany({ where: { id: { in: ids } }, select: { id: true } }),
          ({ id }) => id
        )
      case 'bots':
        return keysOf(await database.bot.findMany({ where: { id: { in: ids } }, select: { id: true } }), ({ id }) => id)
      case 'runs':
        return keysOf(await database.run.findMany({ where: { id: { in: ids } }, select: { id: true } }), ({ id }) => id)
      case 'items':
        return keysOf(
          await database.item.findMany({ where: { id: { in: ids } }, select: { id: true } }),
          ({ id }) => id
        )
      case 'botVersions':
        return keysOf(
          await database.botVersion.findMany({
            where: { OR: parts.map(([botId, version]) => ({ botId: String(botId), version: Number(version) })) },
            select: { botId: true, version: true }
          }),
          ({ botId, version }) => `${botId}/${String(version)}`
        )
      case 'botSecrets':
        return keysOf(
          await database.botSecret.findMany({
            where: {
              OR: parts.map(([botId, destinationId]) => ({
                botId: String(botId),
                destinationId: String(destinationId)
              }))
            },
            select: { botId: true, destinationId: true }
          }),
          ({ botId, destinationId }) => `${botId}/${destinationId}`
        )
      case 'userApiKeys':
        return keysOf(
          await database.userApiKey.findMany({
            where: { OR: parts.map(([userId, provider]) => ({ userId: String(userId), provider: String(provider) })) },
            select: { userId: true, provider: true }
          }),
          ({ userId, provider }) => `${userId}/${provider}`
        )
      case 'deliveries':
        return keysOf(
          await database.delivery.findMany({
            where: {
              OR: parts.map(([runId, destinationId]) => ({
                runId: String(runId),
                destinationId: String(destinationId)
              }))
            },
            select: { runId: true, destinationId: true }
          }),
          ({ runId, destinationId }) => `${runId}/${destinationId}`
        )
      case 'libraryEntries':
        return keysOf(
          await database.libraryEntry.findMany({ where: { id: { in: ids } }, select: { id: true } }),
          ({ id }) => id
        )
      case 'libraryUses':
        return keysOf(
          await database.libraryUse.findMany({
            where: { OR: parts.map(([entryId, botId]) => ({ entryId: String(entryId), botId: String(botId) })) },
            select: { entryId: true, botId: true }
          }),
          ({ entryId, botId }) => `${entryId}/${botId}`
        )
    }
  }

  async publicEntries(addresses: readonly LibraryAddress[]): Promise<ReadonlyMap<string, string>> {
    if (addresses.length === 0) return new Map()
    const rows = await this.database.libraryEntry.findMany({
      where: { visibility: { not: LIBRARY_VISIBILITY.Private }, OR: [...addresses] },
      select: { id: true, kind: true, address: true }
    })
    return new Map(rows.map(({ id, kind, address }) => [keyOfAddress({ kind: kind as LibraryKind, address }), id]))
  }

  async insert<Table extends MigrationTable>(table: Table, rows: MigrationRows[Table]): Promise<void> {
    const { database } = this
    const skipDuplicates = true
    switch (table) {
      case 'users':
        await database.user.createMany({ data: [...(rows as MigrationRows['users'])], skipDuplicates })
        return
      case 'bots':
        await database.bot.createMany({ data: [...(rows as MigrationRows['bots'])], skipDuplicates })
        return
      case 'botVersions':
        await database.botVersion.createMany({
          data: (rows as MigrationRows['botVersions']).map((row) => ({
            ...row,
            configuration: json(row.configuration)
          })),
          skipDuplicates
        })
        return
      case 'botSecrets':
        await database.botSecret.createMany({ data: [...(rows as MigrationRows['botSecrets'])], skipDuplicates })
        return
      case 'userApiKeys':
        await database.userApiKey.createMany({ data: [...(rows as MigrationRows['userApiKeys'])], skipDuplicates })
        return
      case 'runs':
        await database.run.createMany({
          data: (rows as MigrationRows['runs']).map((row) => ({ ...row, stages: json(row.stages) })),
          skipDuplicates
        })
        return
      case 'items':
        await database.item.createMany({
          data: (rows as MigrationRows['items']).map((row) => ({ ...row, foundBy: [...row.foundBy] })),
          skipDuplicates
        })
        return
      case 'deliveries':
        await database.delivery.createMany({
          data: (rows as MigrationRows['deliveries']).map((row) => ({ ...row, messages: json(row.messages) })),
          skipDuplicates
        })
        return
      case 'libraryEntries':
        await database.libraryEntry.createMany({
          data: [...(rows as MigrationRows['libraryEntries'])],
          skipDuplicates
        })
        return
      case 'libraryUses':
        await database.libraryUse.createMany({
          data: (rows as MigrationRows['libraryUses']).map((row) => ({ ...row, topics: [...row.topics] })),
          skipDuplicates
        })
        // The sites of an imported bot are part of its newest version, as the migration of the schema makes them (I-202)
        for (const botId of new Set((rows as MigrationRows['libraryUses']).map((row) => row.botId))) {
          await database.$transaction((transaction) =>
            reconcileSources(transaction, botId, { author: VERSION_AUTHOR.User, at: new Date(), into: 'newest' })
          )
        }
        return
    }
  }
}

const keysOf = <Row>(rows: readonly Row[], key: (row: Row) => string): ReadonlySet<string> => new Set(rows.map(key))
