import { serviceJestConfig } from '../../jest.service.mjs'

export default serviceJestConfig({
  // The process entry only starts the app; the test starts the same app through its factory
  coverageExclusions: [
    'src/main.ts',
    'src/replace-bot-tokens.ts',
    'src/rotate-secrets.ts',
    'src/fetcher-main.ts',
    'src/fetching-servers.ts',
    'src/bind-request-secrets.ts'
  ],
  // A PostgreSQL and a Redis container for the run, for the end-to-end spec of a bot's run
  globalSetup: '<rootDir>/test/e2e/support/global-setup.ts',
  globalTeardown: '<rootDir>/test/e2e/support/global-teardown.ts'
})
