import type { UserKeys } from '../../src/accounts/index.js'
import { RunKeys } from '../../src/service-keys/index.js'

/** The keys of a run where the service has none: every run but a test run takes its user's own. */
export const runKeysOf = (users: Pick<UserKeys, 'open'>): RunKeys =>
  new RunKeys(
    users,
    { hasRoom: () => Promise.resolve(false) },
    () => () => Promise.reject(new Error('the service has no key in this test'))
  )
