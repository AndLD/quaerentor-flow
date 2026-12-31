import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { botConfigurationSchema, type BotConfiguration } from '@quaerentor/contracts'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

// The way back from 0.2.16 to 0.2.15 (28.8): 0.2.15 cannot read a bot whose settings hold `outlets.addByItself`, so the owner runs the statements of
// `docs/operations/going-back-taking-sources.sql` before 0.2.15 starts. Here that very file runs on a real PostgreSQL, over the real tables.

const GOING_BACK = readFileSync(
  join(import.meta.dirname, '../../../../docs/operations/going-back-taking-sources.sql'),
  'utf8'
)
const OWNER = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../contracts/test/fixtures/owner-configuration.json'), 'utf8')
) as Record<string, unknown>

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

/** The configuration with the checkbox as it is stored by 0.2.16: the field is there, on or off. */
function holding(addByItself: boolean): BotConfiguration {
  const base = botConfigurationSchema.parse(OWNER)
  return botConfigurationSchema.parse({
    ...base,
    sources: { ...base.sources, outlets: { ...base.sources.outlets, addByItself } }
  })
}

/** The same configuration as 0.2.15 stored it: `outlets` with no such field. */
function without(configuration: BotConfiguration): unknown {
  const outlets: Record<string, unknown> = { ...configuration.sources.outlets }
  delete outlets['addByItself']
  return plain({ ...configuration, sources: { ...configuration.sources, outlets } })
}

describe('the way back to 0.2.15 for a bot that has its own checkbox of new sources', () => {
  let database: Database
  let drop: () => Promise<void>
  const stamp = new Date('2026-12-30T12:00:00Z')

  beforeAll(async () => {
    const test = await createTestDatabase('taking_sources_going_back')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /** Writes rows without the rows they belong to (users, bots, profiles), which these statements never read. */
  const insert = async (statements: string[]): Promise<void> => {
    await database.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('set local session_replication_role = replica')
      for (const statement of statements) await transaction.$executeRawUnsafe(statement)
    })
  }
  const json = (value: unknown): string => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`

  it('takes the field out of every version, draft and public snapshot that holds it, whichever its value, and touches nothing else', async () => {
    const off = holding(false)
    const on = holding(true)
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()]
    const snapshot = (bot: string, number: number, configuration: BotConfiguration): string =>
      `insert into bot_snapshots (id, bot_id, status, number, made_at, bot_version, fingerprint, settings) values ('${randomUUID()}', '${bot}', 'public', ${String(number)}, now(), 1, 'f', ${json({ topics: configuration.topics, sources: configuration.sources })})`

    await insert([
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${first}', 1, ${json(on)}, '${stamp.toISOString()}')`,
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${first}', 2, ${json(off)}, '${stamp.toISOString()}')`,
      `insert into bot_versions (bot_id, version, configuration, created_at) values ('${second}', 1, ${json(without(on))}, '${stamp.toISOString()}')`,
      `insert into bot_drafts (bot_id, base_version, revision, configuration, created_at, updated_at) values ('${first}', 2, 1, ${json(off)}, now(), now())`,
      `insert into bot_drafts (bot_id, base_version, revision, configuration, created_at, updated_at) values ('${third}', 1, 1, ${json(without(on))}, now(), now())`,
      snapshot(first, 1, off),
      snapshot(second, 1, on)
    ])

    await database.$executeRawUnsafe(GOING_BACK)

    const versions = await database.$queryRawUnsafe<{ bot_id: string; version: number; configuration: unknown }[]>(
      'select bot_id, version, configuration from bot_versions order by bot_id, version'
    )
    const after = new Map(versions.map((row) => [`${row.bot_id}/${String(row.version)}`, row.configuration]))
    expect(after.get(`${first}/1`)).toEqual(without(on))
    expect(after.get(`${first}/2`)).toEqual(without(off))
    expect(after.get(`${second}/1`)).toEqual(without(on))
    expect(JSON.stringify([...after.values()])).not.toContain('addByItself')

    const drafts = await database.$queryRawUnsafe<{ bot_id: string; configuration: unknown }[]>(
      'select bot_id, configuration from bot_drafts'
    )
    expect(drafts.find((row) => row.bot_id === first)?.configuration).toEqual(without(off))
    expect(drafts.find((row) => row.bot_id === third)?.configuration).toEqual(without(on))

    const snapshots = await database.$queryRawUnsafe<{ bot_id: string; settings: Record<string, unknown> }[]>(
      'select bot_id, settings from bot_snapshots'
    )
    for (const row of snapshots) expect(JSON.stringify(row.settings)).not.toContain('addByItself')
    expect(snapshots.find((row) => row.bot_id === first)?.settings['topics']).toEqual(plain(off.topics))

    // Run again: nothing is left to change
    await database.$executeRawUnsafe(GOING_BACK)
    const again = await database.$queryRawUnsafe<{ configuration: unknown }[]>(
      `select configuration from bot_versions where bot_id = '${first}' and version = 2`
    )
    expect(again[0]?.configuration).toEqual(without(off))
  })

  it('leaves no stored version that 0.2.15 could not read, and a version that is read again passes the schema with the checkbox on', async () => {
    const texts = await database.$queryRawUnsafe<{ configuration: Record<string, unknown> }[]>(
      'select configuration from bot_versions'
    )
    for (const { configuration } of texts) {
      expect(JSON.stringify(configuration)).not.toContain('addByItself')
      expect(botConfigurationSchema.parse(configuration).sources.outlets.addByItself).toBe(true)
    }
  })
})
