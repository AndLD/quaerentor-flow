import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { botConfigurationSchema, snapshotSettingsOf, type BotConfiguration } from '@quaerentor/contracts'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

// The way back from 0.2.16 to 0.2.15 needs two scripts: the Bing News one (28.6, 28.7) and the one for the bots' checkbox of new sources (28.8). The release note
// tells the owner to run both before 0.2.15 starts, in one ordered list; this test says that their order does not matter, and that together they leave no stored
// version, draft or public snapshot that holds either of the two things 0.2.15 cannot read.

const read = (name: string): string =>
  readFileSync(join(import.meta.dirname, '../../../../docs/operations', name), 'utf8')
const BING_NEWS = read('going-back-bing-news.sql')
const TAKING_SOURCES = read('going-back-taking-sources.sql')
const CHECK = read('going-back-check.sql')

const OWNER = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../contracts/test/fixtures/owner-configuration.json'), 'utf8')
) as Record<string, unknown>

const BING = {
  id: 'bing-news',
  kind: 'bing-news-rss',
  enabled: false,
  maxCandidates: 30,
  searchesPerRun: 1,
  market: 'uk-UA',
  url: 'https://www.bing.com/news/search'
}

/** A bot as `0.2.16` saves it: Bing News among its sources (off, as a new bot has it) and the checkbox of new sources written in its settings. */
function savedBy0216(addByItself: boolean): BotConfiguration {
  const base = botConfigurationSchema.parse(OWNER)
  return botConfigurationSchema.parse({
    ...base,
    sources: {
      ...base.sources,
      sources: [...base.sources.sources, BING],
      outlets: { ...base.sources.outlets, addByItself }
    }
  })
}

const json = (value: unknown): string => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`

describe('the way back to 0.2.15: both scripts, in either order', () => {
  let database: Database
  let drop: () => Promise<void>
  const stamp = new Date('2026-12-31T12:00:00Z')

  beforeAll(async () => {
    const test = await createTestDatabase('going_back_both')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const reset = async (): Promise<void> => {
    await database.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('set local session_replication_role = replica')
      await transaction.$executeRawUnsafe('delete from bot_versions')
      await transaction.$executeRawUnsafe('delete from bot_drafts')
      await transaction.$executeRawUnsafe('delete from bot_snapshots')
    })
  }

  const load = async (): Promise<void> => {
    const [off, on] = [randomUUID(), randomUUID()]
    const configurations: [string, BotConfiguration][] = [
      [off, savedBy0216(false)],
      [on, savedBy0216(true)]
    ]
    await database.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('set local session_replication_role = replica')
      for (const [bot, configuration] of configurations) {
        await transaction.$executeRawUnsafe(
          `insert into bot_versions (bot_id, version, configuration, created_at) values ('${bot}', 1, ${json(configuration)}, '${stamp.toISOString()}')`
        )
        await transaction.$executeRawUnsafe(
          `insert into bot_drafts (bot_id, base_version, revision, configuration, created_at, updated_at) values ('${bot}', 1, 1, ${json(configuration)}, now(), now())`
        )
        await transaction.$executeRawUnsafe(
          `insert into bot_snapshots (id, bot_id, status, number, made_at, bot_version, fingerprint, settings) values ('${randomUUID()}', '${bot}', 'public', 1, now(), 1, 'f', ${json(snapshotSettingsOf(configuration))})`
        )
      }
    })
  }

  const stored = async (): Promise<string[]> => {
    const rows = await database.$queryRawUnsafe<{ text: string }[]>(
      `select configuration::text as text from bot_versions
       union all select configuration::text from bot_drafts
       union all select settings::text from bot_snapshots`
    )
    return rows.map(({ text }) => text).sort()
  }

  // Each script of the file is wrapped in its own BEGIN/COMMIT, so they run one after the other as a person would run them
  const run = async (...scripts: string[]): Promise<void> => {
    for (const script of scripts) await database.$executeRawUnsafe(script)
  }

  /** The six counts of the check file, in its order. */
  const counts = async (): Promise<number[]> => {
    const rows = await database.$queryRawUnsafe<Record<string, bigint>[]>(CHECK)
    return Object.values(rows[0] ?? {}).map(Number)
  }

  it('leaves the same rows in either order, and none that holds Bing News or the checkbox of new sources', async () => {
    await load()
    // Two bots, each with a version, a draft and a snapshot that hold Bing News and the checkbox
    expect(await counts()).toEqual([2, 2, 2, 2, 2, 2])
    await run(BING_NEWS, TAKING_SOURCES)
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
    const bingFirst = await stored()

    await reset()
    await load()
    await run(TAKING_SOURCES, BING_NEWS)
    const takingFirst = await stored()
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])

    expect(bingFirst).toHaveLength(6)
    expect(takingFirst).toEqual(bingFirst)
    for (const text of bingFirst) {
      expect(text).not.toContain('bing-news')
      expect(text).not.toContain('addByItself')
    }
  })
})
