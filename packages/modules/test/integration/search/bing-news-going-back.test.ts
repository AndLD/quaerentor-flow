import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { botConfigurationSchema, snapshotSettingsOf, type BotConfiguration } from '@quaerentor/contracts'
import { createDatabase, type Database, migrateDatabase } from '../../../src/database/index.js'
import { createTestDatabase } from '../support/test-database.js'

// The way back from 0.2.16 to 0.2.15 (28.6): 0.2.15 cannot read a bot whose settings hold the kind of source `bing-news-rss`, so the owner runs the statements of
// `docs/operations/going-back-bing-news.sql` before 0.2.15 starts. Here that very file runs on a real PostgreSQL, over the real tables.

const GOING_BACK = readFileSync(
  join(import.meta.dirname, '../../../../../docs/operations/going-back-bing-news.sql'),
  'utf8'
)
const OWNER = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../../contracts/test/fixtures/owner-configuration.json'), 'utf8')
) as Record<string, unknown>

const BING = {
  id: 'bing-news',
  kind: 'bing-news-rss',
  enabled: true,
  maxCandidates: 30,
  searchesPerRun: 1,
  market: 'uk-UA',
  url: 'https://www.bing.com/news/search'
}

const searchItem = (id: string, sources: string[]): Record<string, unknown> => ({
  kind: 'search',
  id,
  position: 5,
  text: '{Q}',
  subject: ['q'],
  query: 'a search',
  description: 'What it looks for',
  sources,
  lookBackHours: 24,
  fields: [{ name: 'Q', type: 'text', description: 'the thing' }]
})

/** The owner's configuration with Bing News among its sources and two fixed items that search in it. */
function withBing(): BotConfiguration {
  const base = botConfigurationSchema.parse(OWNER)
  const [first, ...others] = base.topics
  if (first === undefined) throw new Error('The fixture has no topic')
  const items = [
    ...first.fixedItems,
    searchItem('both', ['google-news', 'bing-news']),
    searchItem('only-bing', ['bing-news']),
    searchItem('google', ['google-news'])
  ]
  return botConfigurationSchema.parse({
    ...base,
    topics: [{ ...first, fixedItems: items }, ...others],
    sources: { ...base.sources, sources: [...base.sources.sources.slice(0, 2), BING, ...base.sources.sources.slice(2)] }
  })
}

/** The same configuration as a version that never held Bing News is: no such source, and the items name what is left. */
function withoutBing(configuration: BotConfiguration): BotConfiguration {
  const [first, ...others] = configuration.topics
  if (first === undefined) throw new Error('The fixture has no topic')
  const items = first.fixedItems.map((item) =>
    item.kind === 'search' ? { ...item, sources: item.sources.filter((source) => source !== 'bing-news') } : item
  )
  return botConfigurationSchema.parse({
    ...configuration,
    topics: [{ ...first, fixedItems: items }, ...others],
    sources: {
      ...configuration.sources,
      sources: configuration.sources.sources.filter(({ kind }) => kind !== 'bing-news-rss')
    }
  })
}

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('the way back to 0.2.15 for a bot that has Bing News switched on', () => {
  let database: Database
  let drop: () => Promise<void>
  const stamp = new Date('2026-12-30T12:00:00Z')

  beforeAll(async () => {
    const test = await createTestDatabase('bing_going_back')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /** Writes rows without the rows they belong to (users, bots, profiles), which this statement never reads. */
  const insert = async (statements: string[]): Promise<void> => {
    await database.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('set local session_replication_role = replica')
      for (const statement of statements) await transaction.$executeRawUnsafe(statement)
    })
  }
  const json = (value: unknown): string => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`

  it('takes Bing News out of every version, draft and public snapshot that holds it, and the ids of it out of the fixed items, and touches nothing else', async () => {
    const holding = withBing()
    const clean = botConfigurationSchema.parse(OWNER)
    const [withId, withoutId, secondBot] = [randomUUID(), randomUUID(), randomUUID()]
    const snapshot = (id: string, bot: string, number: number, settings: unknown): string =>
      `insert into bot_snapshots (id, bot_id, status, number, made_at, bot_version, fingerprint, settings) values ('${id}', '${bot}', 'public', ${String(number)}, now(), 1, 'f', ${json(settings)})`
    // The shape the service itself stores (`snapshotSettingsOf`): the bot's sources stand under `sources`, not under the public view's `searchSources`
    const snapshotOf = (configuration: BotConfiguration): unknown => snapshotSettingsOf(configuration)

    await insert([
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${withId}', 1, ${json(clean)}, '${stamp.toISOString()}')`,
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${withId}', 2, ${json(holding)}, '${stamp.toISOString()}')`,
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${withoutId}', 1, ${json(clean)}, '${stamp.toISOString()}')`,
      `insert into bot_drafts (bot_id, base_version, revision, configuration, created_at, updated_at) values ('${withId}', 2, 1, ${json(holding)}, now(), now())`,
      `insert into bot_drafts (bot_id, base_version, revision, configuration, created_at, updated_at) values ('${secondBot}', 1, 1, ${json(clean)}, now(), now())`,
      snapshot(randomUUID(), withId, 1, snapshotOf(holding)),
      snapshot(randomUUID(), withoutId, 1, snapshotOf(clean))
    ])

    await database.$executeRawUnsafe(GOING_BACK)

    const versions = await database.$queryRawUnsafe<{ bot_id: string; version: number; configuration: unknown }[]>(
      'select bot_id, version, configuration from bot_versions order by bot_id, version'
    )
    const after = new Map(versions.map((row) => [`${row.bot_id}/${String(row.version)}`, row.configuration]))
    // The version that held it reads as one that never did, and still passes the schema
    expect(after.get(`${withId}/2`)).toEqual(plain(withoutBing(holding)))
    expect(botConfigurationSchema.safeParse(after.get(`${withId}/2`)).success).toBe(true)
    // The fixed item that named Bing News alone names none, which means every source of the bot
    const items = botConfigurationSchema.parse(after.get(`${withId}/2`)).topics[0]?.fixedItems
    expect(items?.flatMap((item) => (item.kind === 'search' ? [[item.id, item.sources]] : []))).toEqual([
      ['both', ['google-news']],
      ['only-bing', []],
      ['google', ['google-news']]
    ])
    // A version that never held it is the very same JSON
    expect(after.get(`${withId}/1`)).toEqual(plain(clean))
    expect(after.get(`${withoutId}/1`)).toEqual(plain(clean))

    const drafts = await database.$queryRawUnsafe<{ bot_id: string; configuration: unknown }[]>(
      'select bot_id, configuration from bot_drafts'
    )
    expect(drafts.find((row) => row.bot_id === withId)?.configuration).toEqual(plain(withoutBing(holding)))
    expect(drafts.find((row) => row.bot_id === secondBot)?.configuration).toEqual(plain(clean))

    const snapshots = await database.$queryRawUnsafe<{ bot_id: string; settings: unknown }[]>(
      'select bot_id, settings from bot_snapshots'
    )
    expect(snapshots.find((row) => row.bot_id === withId)?.settings).toEqual(plain(snapshotOf(withoutBing(holding))))
    expect(snapshots.find((row) => row.bot_id === withoutId)?.settings).toEqual(plain(snapshotOf(clean)))

    // Run again: nothing is left to change
    await database.$executeRawUnsafe(GOING_BACK)
    const again = await database.$queryRawUnsafe<{ configuration: unknown }[]>(
      `select configuration from bot_versions where bot_id = '${withId}' and version = 2`
    )
    expect(again[0]?.configuration).toEqual(plain(withoutBing(holding)))
  })

  it('leaves no stored version that 0.2.15 could not read', async () => {
    const texts = await database.$queryRawUnsafe<{ configuration: string }[]>(
      "select configuration::text as configuration from bot_versions where configuration::text like '%bing-news%'"
    )
    expect(texts).toEqual([])
  })
})
