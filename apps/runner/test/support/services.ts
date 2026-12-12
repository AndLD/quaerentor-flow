import { DEFAULT_RUNNER_GROUP, systemClock } from '@news-bot/kernel'
import { createDatabase } from '@news-bot/modules/database'
import { createLogger } from '@news-bot/modules/logging'
import { InMemoryJobQueue } from '@news-bot/modules/queue'
import { MissingSecretKeys } from '@news-bot/modules/secrets'
import type { RunnerServices } from '../../src/services.js'

/** The services of a runner under test: a store that is never reached unless a test gives its own, and an in-memory queue. */
export const testServices = (overrides: Partial<RunnerServices> = {}): RunnerServices => ({
  database: createDatabase('postgresql://nobody@localhost:9/none'),
  queue: new InMemoryJobQueue(),
  clock: systemClock,
  cipher: new MissingSecretKeys(),
  runSettings: { limit: 5, pauseAfterFailures: 3 },
  runnerGroup: DEFAULT_RUNNER_GROUP,
  logger: createLogger({ service: 'runner', level: 'silent' }),
  tavilyApiUrl: 'http://localhost:9',
  gemini: { apiUrl: 'http://localhost:9', model: 'test-model', fallbackModel: undefined },
  telegramApiUrl: 'http://localhost:9',
  ...overrides
})
