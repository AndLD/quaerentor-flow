// Jest of packages/bot (stack §4): ts-jest, Istanbul coverage held to the coverage gate of the profile file. Two projects: the unit tests, with no
// I/O, and the integration tests against MongoDB in a container; both run in `test` and `test:coverage`.
// Run Jest by the package's scripts: they pass --experimental-vm-modules, without which the MongoDB driver 7 cannot load a Node module by
// `import()` inside Jest and every connection hangs (I-38). The process itself needs no flag.
const { coverageGate } = require('../../harness-profile.json')

const shared = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
  clearMocks: true
}

/** @type {import('jest').Config} */
module.exports = {
  // The file crawler of Node is enough for one package, and needs no Watchman installed on the machine
  watchman: false,
  // Long enough for a hook that connects to the container of the integration tests
  testTimeout: 30000,
  projects: [
    {
      ...shared,
      displayName: 'unit',
      // The sources are a root too, so that a file no test imports still counts in the coverage
      roots: ['<rootDir>/src', '<rootDir>/test/unit'],
      testMatch: ['**/*.test.ts']
    },
    {
      ...shared,
      displayName: 'integration',
      roots: ['<rootDir>/test/integration'],
      testMatch: ['**/*.test.ts'],
      // One MongoDB container for the run; each worker uses its own database in it (test/integration/support/test-database.ts)
      globalSetup: '<rootDir>/test/integration/support/global-setup.ts',
      globalTeardown: '<rootDir>/test/integration/support/global-teardown.ts'
    }
  ],
  collectCoverageFrom: [
    'src/**/*.ts',
    // The composition root only wires the layers together; the test that starts and stops the process covers it
    '!src/main.ts',
    // Declarations hold types only, with no code to run
    '!src/**/*.d.ts'
  ],
  coverageReporters: ['json', 'json-summary', 'text-summary'],
  coverageThreshold: { global: coverageGate }
}
