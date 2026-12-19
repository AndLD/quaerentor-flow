import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql'

declare global {
  // `var` is the only declaration that reaches `globalThis`
  var postgres: StartedPostgreSqlContainer | undefined
}
