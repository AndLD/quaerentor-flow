// Jest of the web app (record 0007): next/jest compiles TypeScript and JSX, Testing Library renders the components in jsdom. The pages are
// held by the end-to-end specs too; the coverage gate of the profile file counts every source file.
import nextJest from 'next/jest.js'
import profile from '../../harness-profile.json' with { type: 'json' }

const createConfig = nextJest({ dir: './' })

const config = createConfig({
  watchman: false,
  testEnvironment: '<rootDir>/test/support/jsdom-with-fetch.cjs',
  testEnvironmentOptions: { customExportConditions: ['@quaerentor/source', 'browser'] },
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    // The sources of the contracts name their relative imports as built (`./x.js`), as the service's workspaces' tests map them
    '^(\\.{1,2}/.*)\\.js$': '$1'
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  // The same ceiling of a test as the service's workspaces have (jest.service.mjs): a test that renders a page of the admin area and works it step by step
  // takes several seconds when the machine is busy, and is no fault for that (I-250)
  testTimeout: 30000,
  clearMocks: true,
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
  coverageReporters: ['json', 'json-summary', 'text-summary'],
  coverageThreshold: { global: profile.coverageGate }
})

// next-intl and its libraries are ES modules, which next/jest leaves untransformed by default
export default async () => ({
  ...(await config()),
  transformIgnorePatterns: ['/node_modules/(?!(next-intl|use-intl|intl-messageformat|icu-minify|@formatjs)/)']
})
