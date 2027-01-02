// The Jest configuration of the service's workspaces (stack §4): ts-jest on native ES modules, Istanbul coverage held to the coverage gate
// of the profile file. Each workspace passes its own exclusions; `customExportConditions` resolves a sibling workspace to its sources.
import profile from './harness-profile.json' with { type: 'json' }

/**
 * @param {{ coverageExclusions?: string[], globalSetup?: string, globalTeardown?: string }} [options]
 * @returns {import('jest').Config}
 */
export const serviceJestConfig = ({ coverageExclusions = [], ...containers } = {}) => ({
  ...containers,
  watchman: false,
  testEnvironment: 'node',
  testEnvironmentOptions: { customExportConditions: ['@quaerentor/source', 'node', 'node-addons'] },
  extensionsToTreatAsEsm: ['.ts'],
  // A relative import of an ES module names the built file (`./x.js`); the source beside it is `./x.ts`
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: '<rootDir>/tsconfig.json' }] },
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testMatch: ['**/*.test.ts'],
  testTimeout: 30000,
  // A worker keeps the modules of every file it ran (native ES modules are never let go), until it ends at its heap's limit of 4 GB: so one
  // that holds more than this after a file is replaced by a fresh one
  workerIdleMemoryLimit: '1536MB',
  clearMocks: true,
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', ...coverageExclusions.map((path) => `!${path}`)],
  coverageReporters: ['json', 'json-summary', 'text-summary'],
  coverageThreshold: { global: profile.coverageGate }
})
