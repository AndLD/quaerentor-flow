import { NO_ERROR_REPORTER, systemClock } from '@quaerentor/kernel'
import { createFileStorage, createIdentity, DEFAULT_SIGN_UP_LIMITS } from '@quaerentor/modules/accounts'
import { createDatabase } from '@quaerentor/modules/database'
import { AddressLimit, PROXIES_IN_FRONT } from '@quaerentor/modules/http'
import { InMemoryJobQueue, InMemoryResourceSamples } from '@quaerentor/modules/queue'
import { NoPaymentGateway } from '@quaerentor/modules/billing'
import { NO_FILES } from '../../../../packages/modules/test/support/accounts/no-files.js'
import { NO_IDENTITY } from '../../../../packages/modules/test/support/accounts/no-identity.js'
import type { ApiServices } from '../../src/services.js'

/** The address of support that the tests' deployment sets: made up, like every value here. */
export const TEST_SUPPORT = 'support@example.test'

/** The owner that the legal pages name in the tests: made up, like every value here. */
export const TEST_OWNER = { name: 'Test Owner', address: '1 Test Street, Test City', email: 'owner@example.test' }

/** The services of an API under test: a store that is never reached unless a test gives its own, and no user. */
export const testServices = (overrides: Partial<ApiServices> = {}): ApiServices => ({
  isReady: () => Promise.resolve(true),
  database: createDatabase('postgresql://nobody@localhost:9/none'),
  identity: createIdentity(NO_IDENTITY),
  files: createFileStorage(NO_FILES),
  clock: systemClock,
  log: { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined },
  reporter: NO_ERROR_REPORTER,
  encrypter: null,
  telegramApiUrl: 'http://localhost:9',
  serviceBotName: '',
  legalOwner: TEST_OWNER,
  supportAddress: TEST_SUPPORT,
  signUpLimits: DEFAULT_SIGN_UP_LIMITS,
  proxies: PROXIES_IN_FRONT,
  addressLimit: new AddressLimit(systemClock),
  alarms: { send: () => Promise.resolve() },
  emails: { provider: 'none', delivers: false, send: () => Promise.resolve({ messageId: null }) },
  siteUrl: 'http://localhost',
  emailEventsSecret: '',
  emailEventsTopic: '',
  keyCheck: { verdictOf: () => Promise.resolve('valid') },
  queue: new InMemoryJobQueue(),
  samples: new InMemoryResourceSamples(),
  runSettings: { pauseAfterFailures: 3 },
  gateways: { live: new NoPaymentGateway(), test: new NoPaymentGateway() },
  ...overrides
})
