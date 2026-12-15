import { systemClock } from '@news-bot/kernel'
import { createIdentity } from '@news-bot/modules/accounts'
import { createDatabase } from '@news-bot/modules/database'
import { InMemoryJobQueue } from '@news-bot/modules/queue'
import { NO_IDENTITY } from '../../../../packages/modules/test/support/accounts/no-identity.js'
import type { ApiServices } from '../../src/services.js'

/** The services of an API under test: a store that is never reached unless a test gives its own, and no user. */
export const testServices = (overrides: Partial<ApiServices> = {}): ApiServices => ({
  isReady: () => Promise.resolve(true),
  database: createDatabase('postgresql://nobody@localhost:9/none'),
  identity: createIdentity(NO_IDENTITY),
  clock: systemClock,
  encrypter: null,
  telegramApiUrl: 'http://localhost:9',
  queue: new InMemoryJobQueue(),
  runSettings: { limit: 5, pauseAfterFailures: 3 },
  ...overrides
})
