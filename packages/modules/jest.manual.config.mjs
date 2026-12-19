// The manual tests of the service's modules: they call the real services with a key of the one who runs them, so no CI job and no coverage
// runs them. `npm run test:manual -w packages/modules`; without the key the suites are skipped.
import { serviceJestConfig } from '../../jest.service.mjs'

export default {
  ...serviceJestConfig(),
  roots: ['<rootDir>/test/manual'],
  // One request to the model, which may wait on its rate limit
  testTimeout: 120000
}
