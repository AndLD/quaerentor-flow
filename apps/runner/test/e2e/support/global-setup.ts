import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { RedisContainer } from '@testcontainers/redis'

/** The production's PostgreSQL major version on Neon; one container per run, a database per test worker (test-database.ts). */
const IMAGE = 'docker.io/library/postgres:17-alpine'
/** The queue's Redis (record 0004). */
const REDIS_IMAGE = 'docker.io/library/redis:8-alpine'

export default async function setup(): Promise<void> {
  const container = await new PostgreSqlContainer(IMAGE).start()
  process.env['TEST_POSTGRES_URL'] = container.getConnectionUri()
  globalThis.postgres = container

  const redis = await new RedisContainer(REDIS_IMAGE).start()
  process.env['TEST_REDIS_URL'] = redis.getConnectionUrl()
  globalThis.redis = redis
}
