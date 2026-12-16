import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'

/** A new database of this test file, migrated as the API migrates at its start; its client and a way to drop it. */
export async function createTestDatabase(label: string): Promise<{ database: Database; drop: () => Promise<void> }> {
  const server = process.env['TEST_POSTGRES_URL']
  if (!server) throw new Error('No PostgreSQL: the global setup of the tests did not run')
  const name = `${label}_${process.env['JEST_WORKER_ID'] ?? '1'}`
  const admin = createDatabase(server)
  await admin.$executeRawUnsafe(`drop database if exists ${name} with (force)`)
  await admin.$executeRawUnsafe(`create database ${name}`)
  const url = new URL(server)
  url.pathname = `/${name}`
  await migrateDatabase(url.toString())
  const database = createDatabase(url.toString())

  return {
    database,
    drop: async () => {
      await database.$disconnect()
      await admin.$executeRawUnsafe(`drop database ${name} with (force)`)
      await admin.$disconnect()
    }
  }
}
