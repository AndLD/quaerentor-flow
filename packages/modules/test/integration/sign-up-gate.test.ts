import { jest } from '@jest/globals'
import { EMAIL_RETRY, EMAIL_TEMPLATE, emailQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { createServerAdmission } from '../../src/accounts/infrastructure/create-server-admission.js'
import { createUserLimits } from '../../src/plans/infrastructure/create-user-limits.js'
import { PrismaSignUpSettings } from '../../src/accounts/infrastructure/prisma-sign-up-settings.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-15T10:00:00Z')
const person = (
  name: string
): { subject: string; email: string; language: null; emailConfirmed: true; googleOnly: false } => ({
  subject: name,
  email: `${name}@example.com`,
  language: null,
  emailConfirmed: true,
  googleOnly: false
})

describe('the gate of the sign-up in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let users: PrismaUserRepository
  let settings: PrismaSignUpSettings
  const send = jest.fn<JobQueue['send']>(() => Promise.resolve())
  const queue = { send }

  beforeAll(async () => {
    const test = await createTestDatabase('sign_up_gate')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    users = new PrismaUserRepository(database)
    settings = new PrismaSignUpSettings(database)
  })

  beforeEach(async () => {
    send.mockClear()
    await database.user.deleteMany()
    await database.signUpSettings.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('opens accounts by themselves while no admin has set the switches', async () => {
    expect(await settings.switches()).toEqual({ open: true, waitingList: false, cap: null })
    expect(await users.ensure(person('ann'), at)).toMatchObject({ access: 'active' })
  })

  it('keeps whether the identity provider proved the email, at the first sign-in and at each one after', async () => {
    const unproved = { ...person('ann'), emailConfirmed: false } as unknown as ReturnType<typeof person>
    const made = await users.ensure(unproved, at)
    expect((await database.user.findUnique({ where: { id: made?.id } }))?.emailConfirmed).toBe(false)
    await users.ensure(person('ann'), at)
    expect((await database.user.findUnique({ where: { id: made?.id } }))?.emailConfirmed).toBe(true)
  })

  it('tells once of an account that is new, after its record is made', async () => {
    const joined: string[] = []
    const announcing = new PrismaUserRepository(database, async ({ id }) => {
      expect(await database.user.count({ where: { id } })).toBe(1)
      joined.push(id)
    })

    const made = await announcing.ensure(person('ann'), at)
    await announcing.ensure(person('ann'), at)

    expect(joined).toEqual([made?.id])
  })

  it('refuses a new person while the sign-up is closed, and still signs in those who have an account', async () => {
    await users.ensure(person('ann'), at)
    await settings.save({ open: false, waitingList: false, cap: null }, at)

    expect(await users.ensure(person('bob'), at)).toBeNull()
    expect(await users.ensure(person('ann'), at)).toMatchObject({ email: 'ann@example.com', access: 'active' })
    expect(await database.user.count()).toBe(1)
  })

  it('puts a new person on the waiting list, and an approval lets them in once', async () => {
    await settings.save({ open: true, waitingList: true, cap: null }, at)
    const waiting = await users.ensure(person('ann'), at)

    expect(waiting).toMatchObject({ access: 'waiting' })
    expect((await users.waiting()).map(({ email }) => email)).toEqual(['ann@example.com'])
    expect(await users.approve(waiting?.id ?? '')).toMatchObject({ access: 'active' })
    expect(await users.approve(waiting?.id ?? '')).toBeNull()
    expect(await users.waiting()).toEqual([])
  })

  it('opens accounts up to the cap, and sends the next people to the waiting list, even at once', async () => {
    await settings.save({ open: true, waitingList: false, cap: 2 }, at)
    const made = await Promise.all(['ann', 'bob', 'cid', 'dee'].map((name) => users.ensure(person(name), at)))

    expect(made.map((user) => user?.access).sort()).toEqual(['active', 'active', 'waiting', 'waiting'])
    const late = made.find((user) => user?.access === 'waiting')
    // An admin lets a person in past the cap
    expect(await users.approve(late?.id ?? '')).toMatchObject({ access: 'active' })
    expect(await database.user.count({ where: { access: 'active' } })).toBe(3)
  })

  it('makes one account of two first sign-ins of one person at once', async () => {
    const [first, second] = await Promise.all([users.ensure(person('ann'), at), users.ensure(person('ann'), at)])
    expect(first?.id).toBe(second?.id)
  })

  it('keeps the switches an admin set, and refuses a negative cap in the store too', async () => {
    await settings.save({ open: false, waitingList: true, cap: 0 }, at)
    expect(await settings.switches()).toEqual({ open: false, waitingList: true, cap: 0 })
    await expect(settings.save({ open: true, waitingList: false, cap: -1 }, at)).rejects.toThrow()
  })

  it('starts a new store with the waiting list, and lets a person of it in by their email, whatever its case', async () => {
    const admission = createServerAdmission(database, { now: () => at }, queue)

    expect(await admission.startWithWaitingList()).toBe(true)
    expect(await settings.switches()).toEqual({ open: true, waitingList: true, cap: null })
    const waiting = await users.ensure(person('ann'), at)

    expect(await admission.admit('ANN@example.com')).toEqual({ id: waiting?.id, approved: true })
    expect(await admission.admit('ann@example.com')).toEqual({ id: waiting?.id, approved: false })
    expect(await admission.admit('bob@example.com')).toEqual({ refusal: 'no-account' })
    // The email of the approval goes to the queue once, for the person let in and not for the one who was in already
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(
      emailQueue,
      { userId: waiting?.id, template: EMAIL_TEMPLATE.Approval, params: {} },
      { id: `email-approval-${String(waiting?.id)}`, retry: EMAIL_RETRY }
    )
    const limits = createUserLimits(database, { now: () => at })
    expect(await limits.setOverride(waiting?.id ?? '', { runsPer24Hours: 24 })).toMatchObject({
      ok: true,
      value: { runsPer24Hours: 24 }
    })
  })

  it('leaves the switches an admin has set, and lets nobody in by an email that two accounts have', async () => {
    const admission = createServerAdmission(database, { now: () => at }, queue)
    await settings.save({ open: true, waitingList: false, cap: 5 }, at)

    expect(await admission.startWithWaitingList()).toBe(false)
    expect(await settings.switches()).toEqual({ open: true, waitingList: false, cap: 5 })
    await users.ensure(person('ann'), at)
    await users.ensure({ ...person('ann'), subject: 'ann-again' }, at)
    expect(await admission.admit('ann@example.com')).toEqual({ refusal: 'several-accounts' })
  })
})
