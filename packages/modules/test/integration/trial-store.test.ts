import { randomUUID } from 'node:crypto'
import { TRIAL_STATE } from '@quaerentor/contracts'
import { TRIAL_REFUSAL, Trials, type StoredTrial } from '../../src/billing/application/trials.js'
import { PrismaTrialStore } from '../../src/billing/infrastructure/prisma-trial-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const DAY_MS = 24 * 60 * 60 * 1000

describe('the trial in the store (task 17.4)', () => {
  let database: Database
  let drop: () => Promise<void>
  let trials: Trials
  let store: PrismaTrialStore
  let now = new Date('2027-01-10T12:00:00Z')
  const clock = { now: (): Date => now }
  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }
  const told: string[] = []
  const ended: string[] = []
  const admin = randomUUID()
  let open = true

  const plan = async (id: string): Promise<string | undefined> =>
    (await database.user.findUnique({ where: { id }, select: { plan: true } }))?.plan
  const user = async (planId = 'free'): Promise<string> => {
    const id = randomUUID()
    await database.user.create({
      data: { id, email: `${id}@example.com`, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now, plan: planId }
    })
    return id
  }

  beforeAll(async () => {
    const test = await createTestDatabase('trials')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await database.user.create({
      data: { id: admin, email: 'admin@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    store = new PrismaTrialStore(database)
    trials = new Trials(
      store,
      { isOpenFor: () => Promise.resolve(open) },
      {
        tell: (userId: string, notice: { kind: string }) => Promise.resolve(void told.push(`${userId}:${notice.kind}`))
      } as never,
      (trial: StoredTrial) => Promise.resolve(void ended.push(trial.userId)),
      clock,
      randomUUID
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    open = true
    told.length = 0
    ended.length = 0
  })

  it('begins a week of Pro that the user’s plan follows, and drops it to Free at its end, once', async () => {
    const ada = await user()

    const started = await trials.start(ada)

    expect(started).toMatchObject({ ok: true, value: { state: TRIAL_STATE.Running } })
    expect(await plan(ada)).toBe('pro')
    expect(await database.trial.findMany({ where: { userId: ada } })).toMatchObject([
      { kind: 'real', startedAt: now, endsAt: new Date(now.getTime() + 7 * DAY_MS), endedAt: null }
    ])

    later(7 * DAY_MS - 1000)
    await trials.settle()
    expect(await plan(ada)).toBe('pro')

    later(1000)
    await Promise.all([trials.settle(), trials.settle()])
    expect(await plan(ada)).toBe('free')
    expect(ended).toEqual([ada])
    expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Used)
  })

  it('stops the plan at the end of the trial even before the job looks, in what the rule reads', async () => {
    const ada = await user()
    await trials.start(ada)

    later(8 * DAY_MS)

    expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Used)
    expect(await store.overdue(now, 10)).toHaveLength(1)
  })

  it('refuses a second real trial for an account, and two presses at once begin one', async () => {
    const ada = await user()

    const both = await Promise.all([trials.start(ada), trials.start(ada)])

    expect(both.filter(({ ok }) => ok)).toHaveLength(1)
    expect(both.find(({ ok }) => !ok)).toEqual({ ok: false, error: TRIAL_REFUSAL.Running })
    later(8 * DAY_MS)
    await trials.settle()
    expect(await trials.start(ada)).toEqual({ ok: false, error: TRIAL_REFUSAL.Used })
    await expect(
      database.trial.create({
        data: { id: randomUUID(), userId: ada, kind: 'real', startedAt: now, endsAt: new Date(now.getTime() + DAY_MS) }
      })
    ).rejects.toThrow()
  })

  it('begins none while buying is closed, and none for a person who holds Pro already', async () => {
    const grace = await user()
    open = false
    expect(await trials.start(grace)).toEqual({ ok: false, error: TRIAL_REFUSAL.BuyingClosed })
    expect(await database.trial.count({ where: { userId: grace } })).toBe(0)

    open = true
    const pro = await user('pro')
    expect(await trials.start(pro)).toEqual({ ok: false, error: TRIAL_REFUSAL.Covered })
    expect((await trials.mine(pro)).state).toBe(TRIAL_STATE.Covered)
  })

  it('goes on to its end when buying is closed again', async () => {
    const ada = await user()
    await trials.start(ada)

    open = false
    later(DAY_MS)

    expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Running)
    expect(await plan(ada)).toBe('pro')
  })

  it('never lowers the plan given by an admin, and gives way to it at its end', async () => {
    const ada = await user()
    await database.planGrant.create({
      data: { id: randomUUID(), userId: ada, planId: 'custom', startsAt: now, givenBy: admin }
    })
    await database.user.update({ where: { id: ada }, data: { plan: 'custom' } })

    const started = await trials.startTest(ada)
    expect(started.ok).toBe(true)
    expect(await plan(ada)).toBe('custom')

    later(8 * DAY_MS)
    await trials.settle()
    expect(await plan(ada)).toBe('custom')
  })

  it('an admin’s try begins whatever the switch says and uses up nothing of their own trial', async () => {
    const ada = await user()
    open = false

    expect((await trials.startTest(ada)).ok).toBe(true)
    expect(await plan(ada)).toBe('pro')
    later(8 * DAY_MS)
    await trials.settle()
    open = true

    expect(await plan(ada)).toBe('free')
    expect((await trials.mine(ada)).state).toBe(TRIAL_STATE.Available)
    expect((await trials.start(ada)).ok).toBe(true)
  })

  it('tells the notices once, of real trials only', async () => {
    const ada = await user()
    const grace = await user()
    await trials.start(ada)
    await trials.startTest(grace)

    later(4 * DAY_MS + 1000)
    await trials.settle()
    await trials.settle()
    later(3 * DAY_MS - 2000)
    await trials.settle()
    await trials.settle()

    // The trials of the tests before it run on in the same store, and are told too
    expect(told.filter((line) => line.startsWith(ada) || line.startsWith(grace))).toEqual([
      `${ada}:account.trial_ending`,
      `${ada}:account.trial_last_day`
    ])
  })

  it('keeps the length an admin set, with who set it, and erases the trials of an erased account', async () => {
    await trials.setDays(10, admin)
    const ada = await user()

    expect(await trials.forAdmin()).toMatchObject({ days: 10, changedBy: { id: admin } })
    expect((await trials.start(ada)).ok).toBe(true)
    await expect(database.trialSetting.count()).resolves.toBe(1)
    await expect(
      database.$executeRawUnsafe('insert into trial_settings (id, days, changed_at) values (2, 5, now())')
    ).rejects.toThrow()
    await expect(trials.setDays(0, admin)).rejects.toThrow()

    await database.user.delete({ where: { id: ada } })
    expect(await database.trial.count({ where: { userId: ada } })).toBe(0)
  })
})
