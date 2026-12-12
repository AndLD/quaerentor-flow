import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import type { StartedRedisContainer } from '@testcontainers/redis'

declare global {
  // `var` is the only declaration that reaches `globalThis`
  var postgres: StartedPostgreSqlContainer | undefined
  var redis: StartedRedisContainer | undefined
}
