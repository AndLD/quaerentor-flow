import { jest } from '@jest/globals'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertSchemaIsCurrent,
  createDatabase,
  migrateDatabase,
  REQUIRED_MIGRATION,
  SchemaOutOfDate
} from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'
import { randomUUID } from 'node:crypto'
import { fingerprintSql } from '../../src/bots-library/application/snapshot-content.js'
import { Prisma } from '../../src/generated/prisma/client.js'

const packageDirectory = fileURLToPath(new URL('../../', import.meta.url))
const migrations = join(packageDirectory, 'prisma/migrations')

// Each run of `migrateDatabase` starts the Prisma CLI as a process of its own: 0.7 s alone, 1.5 s with all the migrations to apply, and the longest
// test here runs it three times. With a load of 50 to 80 on ten cores the tests took 9 to 13 s, and the failure reported at a load of 65 went past
// the 30 s of the workspace, so this file has a limit that fits what its tests do
jest.setTimeout(120_000)

describe('the migrations', () => {
  it('need the newest migration of the folder', () => {
    const folders = readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory())

    expect(
      folders
        .map((folder) => folder.name)
        .sort()
        .at(-1)
    ).toBe(REQUIRED_MIGRATION)
  })

  it('change nothing on a second run, and a store without them is refused', async () => {
    const test = await createTestDatabase('migrations_twice')
    const database = createDatabase(test.url)

    await expect(assertSchemaIsCurrent(database)).rejects.toThrow(SchemaOutOfDate)
    await migrateDatabase(test.url)
    const second = await migrateDatabase(test.url)

    expect(second).toContain('No pending migrations to apply')
    await expect(assertSchemaIsCurrent(database)).resolves.toBeUndefined()
    await database.$disconnect()
    await test.drop()
  })

  it("keep the old code working through an expand, and the new code's through the contract after it", async () => {
    const test = await createTestDatabase('migrations_steps')
    // A copy of the schema, to which this test adds the two steps of a change of a column: `enabled` becomes `mode`
    const copy = mkdtempSync(join(tmpdir(), 'migrations-'))
    cpSync(join(packageDirectory, 'prisma'), join(copy, 'prisma'), { recursive: true })
    writeFileSync(
      join(copy, 'prisma.config.ts'),
      "export default { schema: 'prisma/schema', migrations: { path: 'prisma/migrations' }, datasource: { url: process.env['DIRECT_DATABASE_URL'] } }\n"
    )
    const addMigration = async (name: string, sql: string): Promise<void> => {
      mkdirSync(join(copy, 'prisma/migrations', name))
      writeFileSync(join(copy, 'prisma/migrations', name, 'migration.sql'), sql)
      await migrateDatabase(test.url, copy)
    }
    const database = createDatabase(test.url)
    // A table of this test's own, which the release before reads and writes by `enabled` and the release after by `mode`
    const oldCode = {
      save: (enabled: boolean) =>
        database.$executeRaw`insert into probe_mode (id, enabled, updated_at) values (1, ${enabled}, now())
          on conflict (id) do update set enabled = excluded.enabled`,
      read: () => database.$queryRaw<{ enabled: boolean }[]>`select enabled from probe_mode`
    }
    const newCode = {
      save: (mode: string) =>
        database.$executeRaw`insert into probe_mode (id, mode, updated_at) values (1, ${mode}, now())
          on conflict (id) do update set mode = excluded.mode`,
      read: () => database.$queryRaw<{ mode: string }[]>`select mode from probe_mode`
    }
    await migrateDatabase(test.url, copy)
    await addMigration(
      '20980101000000_probe',
      'create table probe_mode (id int primary key, enabled boolean not null, updated_at timestamptz not null);'
    )

    await addMigration(
      '20990101000000_expand',
      `alter table probe_mode add column mode text;
       alter table probe_mode alter column enabled set default false;`
    )
    await oldCode.save(true)
    await newCode.save('on')
    expect(await oldCode.read()).toEqual([{ enabled: true }])

    await addMigration('20990102000000_contract', 'alter table probe_mode drop column enabled;')
    await newCode.save('off')

    expect(await newCode.read()).toEqual([{ mode: 'off' }])
    await database.$disconnect()
    await test.drop()
    rmSync(copy, { recursive: true, force: true })
  })

  it('puts the sites that a bot has into its newest version and the fingerprints of its snapshots over them (I-202)', async () => {
    const test = await createTestDatabase('version_sources')
    const copy = mkdtempSync(join(tmpdir(), 'migrations-'))
    cpSync(join(packageDirectory, 'prisma'), join(copy, 'prisma'), { recursive: true })
    writeFileSync(
      join(copy, 'prisma.config.ts'),
      "export default { schema: 'prisma/schema', migrations: { path: 'prisma/migrations' }, datasource: { url: process.env['DIRECT_DATABASE_URL'] } }\n"
    )
    const name = '20270102020000_bot_version_sources'
    // The migration of the guests (22.1) names the author of a version, which the one under test adds: it waits for it
    const later = '20270103090000_bot_guests'
    rmSync(join(copy, 'prisma/migrations', name), { recursive: true })
    rmSync(join(copy, 'prisma/migrations', later), { recursive: true })
    // The migration of sharing across the service (22.5) alters the table of the guests, which waits for it
    rmSync(join(copy, 'prisma/migrations', '20270103120000_guests_across_service'), { recursive: true })
    // So does the migration of the choice of what stays active (17.9), which adds a column to it
    rmSync(join(copy, 'prisma/migrations', '20270118120000_plan_choices'), { recursive: true })
    await migrateDatabase(test.url, copy)
    const database = createDatabase(test.url)
    const user = '00000000-0000-4000-8000-00000000000a'
    const bot = '00000000-0000-4000-8000-0000000000b1'
    const empty = '00000000-0000-4000-8000-0000000000b2'
    const at = new Date('2026-12-25T10:00:00Z')
    await database.user.create({ data: { id: user, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at } })
    for (const [id, version] of [
      [bot, 2],
      [empty, 1]
    ] as const) {
      await database.bot.create({
        data: { id, userId: user, name: id.slice(-2), state: 'active', version, createdAt: at, updatedAt: at }
      })
      for (let each = 1; each <= version; each += 1) {
        await database.$executeRaw`insert into bot_versions (bot_id, version, configuration, created_at)
          values (${id}::uuid, ${each}, ${JSON.stringify({
            language: 'uk',
            description: 'v' + String(each),
            topics: [],
            destinations: [],
            sources: {
              sources: [
                { id: 'rss', kind: 'rss', feeds: [{ domain: 'hidden.example', url: 'https://hidden.example/rss' }] }
              ]
            }
          })}::jsonb, ${at})`
      }
    }
    const entry = async (kind: string, address: string, visibility = 'approved'): Promise<string> =>
      (
        await database.libraryEntry.create({
          data: { id: randomUUID(), kind, address, name: address, visibility, createdAt: at, updatedAt: at }
        })
      ).id
    const used = async (entryId: string, change: { private?: boolean } = {}): Promise<void> => {
      await database.libraryUse.create({
        data: { entryId, botId: bot, private: change.private ?? false, createdAt: at }
      })
    }
    await used(await entry('outlet', 'b.example'))
    await used(await entry('domain', 'A.example'), { private: true })
    await used(await entry('feed', 'https://plain.example/rss'))
    await used(await entry('feed', 'https://hidden.example/rss'), { private: true })
    // A feed that the settings do not hold is not among the sources, and a site whose entry is private is a private one
    await used(await entry('feed', 'https://draft.example/rss'), { private: true })
    await used(await entry('domain', 'secret.example', 'private'))
    await database.botProfile.create({ data: { botId: bot, createdAt: at, updatedAt: at } })
    await database.botSnapshot.create({
      data: { id: randomUUID(), botId: bot, status: 'public', number: 1, madeAt: at, botVersion: 2, fingerprint: 'old' }
    })

    for (const folder of [name, later]) {
      cpSync(join(packageDirectory, 'prisma/migrations', folder), join(copy, 'prisma/migrations', folder), {
        recursive: true
      })
    }
    await migrateDatabase(test.url, copy)

    const versions = await database.botVersion.findMany({ where: { botId: bot }, orderBy: { version: 'asc' } })
    expect(versions.map(({ author, changes, sources }) => [author, changes, sources])).toEqual([
      ['user', [], []],
      [
        'user',
        [],
        [
          { kind: 'domain', address: 'A.example', private: true },
          { kind: 'domain', address: 'secret.example', private: true },
          { kind: 'feed', address: 'https://hidden.example/rss', private: true },
          { kind: 'outlet', address: 'b.example', private: false }
        ]
      ]
    ])
    expect(
      (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: empty, version: 1 } } })).sources
    ).toEqual([])
    const [expected] = await database.$queryRaw<{ fingerprint: string }[]>(
      Prisma.sql`select ${Prisma.raw(fingerprintSql('v.configuration', 'v.sources'))} as fingerprint from bot_versions v where v.bot_id = ${bot}::uuid and v.version = 2`
    )
    expect((await database.botSnapshot.findFirstOrThrow({ where: { botId: bot } })).fingerprint).toBe(
      expected?.fingerprint
    )
    expect(expected?.fingerprint).toMatch(/^[0-9a-f]{32}$/)
    await database.$disconnect()
    await test.drop()
    rmSync(copy, { recursive: true, force: true })
  })

  it('names the owner as the author of each version of a user and of each run started by hand, which no guest could make before (22.1)', async () => {
    const test = await createTestDatabase('bot_guests_backfill')
    const copy = mkdtempSync(join(tmpdir(), 'migrations-'))
    cpSync(join(packageDirectory, 'prisma'), join(copy, 'prisma'), { recursive: true })
    writeFileSync(
      join(copy, 'prisma.config.ts'),
      "export default { schema: 'prisma/schema', migrations: { path: 'prisma/migrations' }, datasource: { url: process.env['DIRECT_DATABASE_URL'] } }\n"
    )
    const name = '20270103090000_bot_guests'
    rmSync(join(copy, 'prisma/migrations', name), { recursive: true })
    // The migration of sharing across the service (22.5) alters the table of the guests, which waits for it
    rmSync(join(copy, 'prisma/migrations', '20270103120000_guests_across_service'), { recursive: true })
    // So does the migration of the choice of what stays active (17.9), which adds a column to it
    rmSync(join(copy, 'prisma/migrations', '20270118120000_plan_choices'), { recursive: true })
    await migrateDatabase(test.url, copy)
    const database = createDatabase(test.url)
    const owner = '00000000-0000-4000-8000-00000000000a'
    const bot = '00000000-0000-4000-8000-0000000000b1'
    const at = new Date('2026-12-25T10:00:00Z')
    await database.user.create({ data: { id: owner, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at } })
    await database.bot.create({
      data: { id: bot, userId: owner, name: 'News', state: 'active', version: 3, createdAt: at, updatedAt: at }
    })
    for (const [version, author] of [
      [1, 'user'],
      [2, 'service'],
      [3, 'admin']
    ] as const) {
      await database.$executeRaw`insert into bot_versions (bot_id, version, configuration, created_at, author)
        values (${bot}::uuid, ${version}, '{}'::jsonb, ${at}, ${author})`
    }
    const runs = [
      ['manual', false],
      ['preview', false],
      ['test', false],
      ['channel_test', false],
      ['scheduled', false],
      ['manual', true]
    ] as const
    for (const [index, [trigger, byAdmin]] of runs.entries()) {
      await database.$executeRaw`insert into runs (id, bot_id, user_id, bot_version, trigger, by_admin, state, stages, created_at, updated_at)
        values (${randomUUID()}::uuid, ${bot}::uuid, ${owner}::uuid, 1, ${trigger}, ${byAdmin}, 'published', '{}'::jsonb, ${new Date(at.getTime() + index)}, ${at})`
    }

    cpSync(join(packageDirectory, 'prisma/migrations', name), join(copy, 'prisma/migrations', name), {
      recursive: true
    })
    await migrateDatabase(test.url, copy)

    const versions = await database.$queryRaw<{ version: number; author_user_id: string | null }[]>`
      select version, author_user_id from bot_versions where bot_id = ${bot}::uuid order by version`
    const started = await database.$queryRaw<{ trigger: string; by_admin: boolean; started_by: string | null }[]>`
      select trigger, by_admin, started_by from runs where bot_id = ${bot}::uuid order by created_at`
    expect(versions).toEqual([
      { version: 1, author_user_id: owner },
      { version: 2, author_user_id: null },
      { version: 3, author_user_id: null }
    ])
    expect(started).toEqual([
      { trigger: 'manual', by_admin: false, started_by: owner },
      { trigger: 'preview', by_admin: false, started_by: owner },
      { trigger: 'test', by_admin: false, started_by: owner },
      { trigger: 'channel_test', by_admin: false, started_by: owner },
      { trigger: 'scheduled', by_admin: false, started_by: null },
      { trigger: 'manual', by_admin: true, started_by: null }
    ])
    await database.$disconnect()
    await test.drop()
    rmSync(copy, { recursive: true, force: true })
  })

  it('keeps the view news_items over items, through which the release before writes and deletes (I-84)', async () => {
    const test = await createTestDatabase('items_view')
    await migrateDatabase(test.url)
    const database = createDatabase(test.url)

    await database.$executeRaw`insert into news_items (id, bot_id, run_id, title, link, normalized_link, source, summary, published_at,
      found_by, topic_id, importance, created_at) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 't', 'l', 'l', 's', 'x',
      now(), array['a'], 'x', 1, now())`
    expect(await database.item.count()).toBe(1)
    await database.$executeRaw`delete from news_items`
    expect(await database.item.count()).toBe(0)

    await database.$disconnect()
    await test.drop()
  })
})
