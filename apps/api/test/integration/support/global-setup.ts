import { PostgreSqlContainer } from '@testcontainers/postgresql'

/** The production's PostgreSQL major version on Neon (record 0003); one container per run, a database per test file. */
const IMAGE = 'docker.io/library/postgres:17-alpine'

export default async function setup(): Promise<void> {
  const container = await new PostgreSqlContainer(IMAGE).start()
  process.env['TEST_POSTGRES_URL'] = container.getConnectionUri()
  globalThis.postgres = container
}
