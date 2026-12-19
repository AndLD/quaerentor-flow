import { createDatabase, type Database } from '../../../src/database/index.js'

function serverUrl(): string {
  const url = process.env['TEST_POSTGRES_URL']
  if (!url) throw new Error('No PostgreSQL: the global setup of the tests did not run')
  return url
}

/** A new, empty database of this test worker; its address and a way to drop it. */
export async function createTestDatabase(label: string): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `${label}_${process.env['JEST_WORKER_ID'] ?? '1'}`
  const server: Database = createDatabase(serverUrl())
  await server.$executeRawUnsafe(`drop database if exists ${name} with (force)`)
  await server.$executeRawUnsafe(`create database ${name}`)
  const url = new URL(serverUrl())
  url.pathname = `/${name}`

  return {
    url: url.toString(),
    drop: async () => {
      await server.$executeRawUnsafe(`drop database ${name} with (force)`)
      await server.$disconnect()
    }
  }
}
