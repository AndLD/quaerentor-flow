import { SERVICE_BOT_CHECK, serviceResourcesSchema, SETUP_STEP } from '@quaerentor/contracts'
import { ServiceResourcesOfAdmin } from '../../src/admin-dashboard/application/service-resources.js'
import { PrismaServiceResourcesStore } from '../../src/admin-dashboard/infrastructure/prisma-service-resources-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { DEFAULT_TEST_RUN_LIMITS, saveTestLimits, testLimitsOf, withStoredTestLimits } from '../../src/runs/index.js'
import { createServiceKeyRepository } from '../../src/service-keys/index.js'
import { PrismaServiceCheckStore } from '../../src/service-watch/infrastructure/prisma-service-check-store.js'
import { PrismaTestModeRepository } from '../../src/test-mode/infrastructure/prisma-test-mode-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const KEY = '00000000-0000-4000-8000-0000000000e1'
const NOW = new Date('2026-12-21T12:00:00Z')
const SETTINGS = { pauseAfterFailures: 3, testRuns: DEFAULT_TEST_RUN_LIMITS }

describe('the service’s resources in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let admin: ServiceResourcesOfAdmin

  beforeAll(async () => {
    const test = await createTestDatabase('service_resources')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, NOW)
    admin = new ServiceResourcesOfAdmin(
      createServiceKeyRepository(database),
      new PrismaServiceResourcesStore(database),
      {
        read: () => testLimitsOf(withStoredTestLimits(database, SETTINGS)),
        save: (limits, at) => saveTestLimits(database, limits, at)
      },
      { now: () => NOW }
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('reads the keys with their use by day and their checks, the bot’s check, the funnel and no key', async () => {
    const keys = createServiceKeyRepository(database)
    await keys.add({
      id: KEY,
      provider: 'tavily',
      label: 'one',
      record: 'the-envelope',
      hint: 'abcd',
      fingerprint: 'f',
      keyId: 'k',
      cap: 100,
      prices: { inputPerMillionTokens: 0, outputPerMillionTokens: 0, perRequest: 3 },
      createdAt: NOW
    })
    await keys.reserve(KEY, '2026-12', 100, '2026-12-20')
    await keys.reserve(KEY, '2026-12', 100, '2026-12-21')
    await keys.spent(KEY, '2026-12', { inputTokens: 0, outputTokens: 0, costMicros: 3 }, '2026-12-21')
    const checks = new PrismaServiceCheckStore(database)
    await checks.record(KEY, new Date('2026-12-21T11:00:00Z'), null)
    await checks.record(KEY, NOW, 'refused')
    await checks.record(SERVICE_BOT_CHECK, NOW, null)
    await new PrismaTestModeRepository(database).markSetup(ANN, SETUP_STEP.Opened, NOW)

    const read = serviceResourcesSchema.parse(await admin.read())

    expect(read.keys).toMatchObject([
      {
        id: KEY,
        requests: 2,
        costMicros: 3,
        left: 98,
        outFor: null,
        check: { okAt: '2026-12-21T11:00:00.000Z', badAt: NOW.toISOString(), reason: 'refused' }
      }
    ])
    expect(read.keys[0]?.days.slice(-2)).toEqual([
      { day: '2026-12-20', requests: 1 },
      { day: '2026-12-21', requests: 1 }
    ])
    expect(read.keys[0]?.days).toHaveLength(30)
    expect(read.bot).toEqual({ okAt: NOW.toISOString(), badAt: null, reason: null })
    expect(read.funnel[0]?.steps[0]).toMatchObject({ step: 'opened', reached: 1 })
    expect(read.testDays).toHaveLength(30)
    expect(JSON.stringify(read)).not.toContain('the-envelope')
  })

  it('reads a check that never had a good answer', async () => {
    await new PrismaServiceCheckStore(database).record('other', NOW, 'unavailable')

    expect((await new PrismaServiceResourcesStore(database).checks()).get('other')).toEqual({
      okAt: null,
      badAt: NOW.toISOString(),
      reason: 'unavailable'
    })
  })

  it('tells when the last check of a target failed, and nothing for one that never was or last passed', async () => {
    const checks = new PrismaServiceCheckStore(database)
    const later = new Date(NOW.getTime() + 60_000)

    await expect(checks.lastFailure('never-checked')).resolves.toBeNull()
    // The key was refused at NOW and has not passed since; the other target never passed
    await expect(checks.lastFailure(KEY)).resolves.toEqual(NOW)
    await expect(checks.lastFailure('other')).resolves.toEqual(NOW)
    await checks.record('other', later, null)
    await expect(checks.lastFailure('other')).resolves.toBeNull()
    await checks.record('other', new Date(later.getTime() + 60_000), 'unavailable')
    await expect(checks.lastFailure('other')).resolves.toEqual(new Date(later.getTime() + 60_000))
  })

  it('takes a reason it does not know for none', async () => {
    await database.serviceCheck.update({ where: { target: KEY }, data: { reason: 'odd' } })

    expect((await admin.read()).keys[0]?.check.reason).toBeNull()
  })

  it('takes a key out of use until it is put back, and knows no key of another id', async () => {
    expect(await admin.withdraw(KEY)).toBe(true)
    expect((await admin.read()).keys[0]?.outFor).toBe('withdrawn')
    // The late answer of a request in flight does not turn the withdrawal into a spent key
    await createServiceKeyRepository(database).takeOut(KEY, 'spent', '2026-12')
    expect((await admin.read()).keys[0]?.outFor).toBe('withdrawn')
    expect(await admin.restore(KEY)).toBe(true)
    expect((await admin.read()).keys[0]?.outFor).toBeNull()
    expect(await admin.withdraw(ANN)).toBe(false)
    expect(await admin.restore(ANN)).toBe(false)
  })

  it('applies the limits an admin sets at once, and the configuration’s while none is set', async () => {
    expect((await admin.read()).limits).toEqual(DEFAULT_TEST_RUN_LIMITS)

    await admin.changeLimits({ ...DEFAULT_TEST_RUN_LIMITS, perUser: 9 })
    await admin.changeLimits({ ...DEFAULT_TEST_RUN_LIMITS, perUser: 7 })

    expect((await admin.read()).limits.perUser).toBe(7)
    expect((await testLimitsOf(withStoredTestLimits(database, SETTINGS))).perUser).toBe(7)
    // A row saved before the share kept for the tests existed takes the configuration's value for it (13.21)
    const before = Object.fromEntries(
      Object.entries({ ...DEFAULT_TEST_RUN_LIMITS, perUser: 7 }).filter(([name]) => name !== 'keptForTestsPercent')
    )
    await database.testModeLimits.update({ where: { id: 1 }, data: { limits: before } })
    const configured = { ...SETTINGS, testRuns: { ...DEFAULT_TEST_RUN_LIMITS, keptForTestsPercent: 55 } }
    expect(await testLimitsOf(withStoredTestLimits(database, configured))).toMatchObject({
      perUser: 7,
      keptForTestsPercent: 55
    })
    // A row that no longer fits its form counts as none
    await database.testModeLimits.update({ where: { id: 1 }, data: { limits: { perUser: 'many' } } })
    expect((await testLimitsOf(withStoredTestLimits(database, SETTINGS))).perUser).toBe(DEFAULT_TEST_RUN_LIMITS.perUser)
  })
})
