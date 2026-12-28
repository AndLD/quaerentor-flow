import { DEFAULT_RUNNER_GROUP, STAGE, systemClock } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { MissingSecretKeys } from '@quaerentor/modules/secrets'
import type { RunnerServices } from '../../src/services.js'

/** The services of a runner under test: a store that is never reached unless a test gives its own, and an in-memory queue. */
export const testServices = (overrides: Partial<RunnerServices> = {}): RunnerServices => ({
  database: createDatabase('postgresql://nobody@localhost:9/none'),
  queue: new InMemoryJobQueue(),
  clock: systemClock,
  cipher: new MissingSecretKeys(),
  runSettings: { pauseAfterFailures: 3 },
  runnerGroup: DEFAULT_RUNNER_GROUP,
  stageConcurrency: { [STAGE.Runs]: 2, [STAGE.Search]: 2, [STAGE.Writing]: 2, [STAGE.Publishing]: 2 },
  logger: createLogger({ service: 'runner', level: 'silent' }),
  tavilyApiUrl: 'http://localhost:9',
  gemini: { apiUrl: 'http://localhost:9', model: 'test-model', fallbackModel: undefined },
  telegramApiUrl: 'http://localhost:9',
  serviceBot: { apiUrl: 'http://localhost:9', token: '', polls: false, siteUrl: '', contact: '' },
  ...overrides
})
