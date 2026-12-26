import { randomUUID } from 'node:crypto'
import { COVER_COLOR, type CoverColor, readStoredConfiguration } from '@quaerentor/contracts'
import type { Database } from '../../src/database/index.js'
import { Prisma } from '../../src/generated/prisma/client.js'
import { SNAPSHOT_STATUS, type SnapshotStatus } from '../../src/bots-library/application/bots-library-store.js'
import { fingerprintSql, liveContentOf, tagKeysOf } from '../../src/bots-library/application/snapshot-content.js'
import type { PublicSource } from '../../src/library/index.js'
import { viewOf } from './sources-view.js'

/**
 * Makes a snapshot of a bot as it is saved now, as a row (I-199), for the tests that put a bot in the library by writing its profile: the profile is
 * what the user chose, and the snapshot is what the public reads. A bot with no profile gets none here, so write the profile first.
 */
export async function seedSnapshot(
  database: Database,
  botId: string,
  change: { status?: SnapshotStatus; at?: Date; sources?: readonly PublicSource[]; number?: number } = {}
): Promise<string> {
  const bot = await database.bot.findUniqueOrThrow({
    where: { id: botId },
    select: {
      name: true,
      profile: true,
      versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, configuration: true } }
    }
  })
  const newest = bot.versions[0]
  const reading = newest === undefined ? undefined : readStoredConfiguration(newest.configuration)
  if (newest === undefined || reading === undefined || !reading.readable || bot.profile === null) {
    throw new Error('the bot needs a version of its settings that can be read, and a profile')
  }
  const content = liveContentOf({
    name: bot.name,
    configuration: reading.configuration,
    description: bot.profile.description,
    imageKey: bot.profile.imageKey,
    coverImageKey: bot.profile.coverImageKey,
    coverColor: Object.values(COVER_COLOR).find((known: CoverColor) => known === bot.profile?.coverColor) ?? null,
    sources: viewOf(change.sources)
  })
  const [row] = await database.$queryRaw<{ fingerprint: string }[]>(Prisma.sql`
    select ${Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))} as fingerprint
    from bot_versions v where v.bot_id = ${botId}::uuid and v.version = ${newest.version}`)
  const last = await database.botSnapshot.aggregate({ where: { botId }, _max: { number: true } })
  const id = randomUUID()
  await database.botSnapshot.create({
    data: {
      id,
      botId,
      status: change.status ?? SNAPSHOT_STATUS.Public,
      number: change.number ?? (last._max.number ?? 0) + 1,
      madeAt: change.at ?? new Date(),
      botVersion: newest.version,
      fingerprint: row?.fingerprint ?? '',
      name: content.name,
      tags: [...content.tags],
      tagKeys: tagKeysOf(content.tags),
      language: content.settings.language,
      description: content.description,
      imageKey: content.imageKey,
      coverImageKey: content.coverImageKey,
      coverColor: content.coverColor,
      settings: content.settings,
      sources: content.sources.map((source) => ({ ...source }))
    }
  })
  return id
}
