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
