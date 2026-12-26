import 'reflect-metadata'
import { RUN_TRIGGER } from '@quaerentor/kernel'
import { RunKeysModule } from '../../../src/service-keys/service-keys.module.js'
import { RUN_KEYS, RunKeys } from '../../../src/service-keys/application/run-keys.js'
import { SERVICE_KEY_POOL, ServiceKeyPool } from '../../../src/service-keys/application/service-key-pool.js'

type Provider = { provide: symbol; useFactory: (...args: unknown[]) => unknown }
const providers = Reflect.getMetadata('providers', RunKeysModule) as Provider[]
const factoryOf = (token: symbol): Provider['useFactory'] => {
  const found = providers.find(({ provide }) => provide === token)
  if (found === undefined) throw new Error('no such provider')
  return found.useFactory
}
const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const clock = { now: () => new Date('2026-12-24T10:00:00Z') }

describe("the module of the runner's keys (task 13.21)", () => {
  it('reads the share kept for the tests from the limits when a request is reserved, and puts a key of the service where the user is on them', async () => {
    const reads: number[] = []
    const database = {
      serviceKey: { findMany: () => Promise.resolve([]) },
      testModeLimits: {
        findUnique: () => {
          reads.push(1)
          return Promise.resolve(null)
        }
      }
    }
    const pool = factoryOf(SERVICE_KEY_POOL)(database, {}, clock, log, { pauseAfterFailures: 3 }) as ServiceKeyPool

    expect(pool).toBeInstanceOf(ServiceKeyPool)
    expect(await pool.reserve('gemini', new Set(), 'bots')).toBeNull()
    expect(reads).toHaveLength(1)

    const users = {
      open: () =>
        Promise.resolve({
          key: 'held',
          found: () => Promise.resolve(),
          owner: { source: 'service' },
          named: (reason: string) => reason
        })
    }
    const runKeys = factoryOf(RUN_KEYS)(users, pool) as RunKeys
    const opened = await runKeys.open({ userId: 'ann', trigger: RUN_TRIGGER.Scheduled }, 'gemini')

    await expect(opened?.fetch?.('https://gemini.example', { method: 'POST' })).rejects.toThrow(/no key of gemini/)
    expect(reads).toHaveLength(2)
  })
})
