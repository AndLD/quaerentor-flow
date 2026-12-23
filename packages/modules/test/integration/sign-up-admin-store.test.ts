import { randomUUID } from 'node:crypto'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/domain/role.js'
import { PrismaSignUpAdminStore } from '../../src/admin-signup/infrastructure/prisma-sign-up-admin-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the sign-up in the admin area, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaSignUpAdminStore
  const at = new Date('2026-12-17T10:00:00Z')
  const [ann, bob, cy, dee, eve] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()]

  beforeAll(async () => {
    const test = await createTestDatabase('sign_up_admin_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaSignUpAdminStore(database)
  })

  beforeEach(async () => {
    await database.waitlistGroup.deleteMany()
    await database.bot.deleteMany()
    await database.userRole.deleteMany()
    await database.user.deleteMany()
    for (const [n, id, email, access] of [
      [1, ann, 'ann@example.com', 'active'],
      [2, bob, 'bob@example.com', 'waiting'],
      [3, cy, 'cy@example.com', 'waiting'],
      [4, dee, 'dee@example.com', 'waiting'],
      [5, eve, 'eve@example.com', 'blocked']
    ] as const) {
      await database.user.create({
        data: {
          id,
          email,
          access,
          language: 'en',
          timeZone: 'Europe/Kyiv',
          createdAt: new Date(at.getTime() + n * 60_000)
        }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts the active accounts and the people who wait, and lists the longest-waiting first, up to a limit', async () => {
    expect(await store.activeAccounts()).toBe(1)
    expect(await store.waitingCount()).toBe(3)
    expect((await store.waiting(2)).map(({ id }) => id)).toEqual([bob, cy])
    expect(await store.waiting(10)).toHaveLength(3)
    expect(await store.waiting(1)).toMatchObject([{ email: 'bob@example.com', name: null }])
  })

  describe('the groups let in by a number (task 13.16)', () => {
    const groupId = randomUUID()
    const later = new Date(at.getTime() + 3_600_000)

    it('passes over the people whose email is not confirmed, and lists the others longest-waiting first', async () => {
      await database.user.update({ where: { id: bob }, data: { emailConfirmed: false } })
      expect(await store.confirmedWaitingCount()).toBe(2)
      expect((await store.nextConfirmedWaiting(10)).map(({ id }) => id)).toEqual([cy, dee])
      expect((await store.nextConfirmedWaiting(1)).map(({ id }) => id)).toEqual([cy])
      expect(await store.waitingCount()).toBe(3)
    })

    it('says whether an account still waits', async () => {
      expect(await store.isWaiting(bob)).toBe(true)
      expect(await store.isWaiting(ann)).toBe(false)
    })

    it('keeps a group with its size, and counts those of it who saw a first post and chose real work', async () => {
      await store.recordGroup({ id: groupId, at: later, requested: 5, members: [bob, cy, dee] })
      await store.recordGroup({ id: randomUUID(), at, requested: 1, members: [ann] })
      for (const [userId, step] of [
        [bob, 'post-seen'],
        [cy, 'post-seen'],
        [cy, 'real-work-chosen'],
        [dee, 'opened'],
        [ann, 'post-seen']
      ] as const) {
        await database.setupMark.create({ data: { userId, step, at } })
      }
      const [newest, oldest] = await store.groups(10)
      expect(newest).toEqual({ id: groupId, admittedAt: later, requested: 5, size: 3, firstPost: 2, realWork: 1 })
      expect(oldest).toMatchObject({ size: 1, firstPost: 1, realWork: 0 })
      expect(await store.groups(1)).toHaveLength(1)
    })

    it('keeps the size of a group when one of its people is deleted later', async () => {
      await store.recordGroup({ id: groupId, at, requested: 3, members: [bob, cy] })
      await database.user.delete({ where: { id: bob } })
      expect(await store.groups(10)).toMatchObject([{ size: 2 }])
      expect(await database.waitlistGroupMember.count()).toBe(1)
    })

    it('lets a person be in one group only', async () => {
      await store.recordGroup({ id: groupId, at, requested: 1, members: [bob] })
      await expect(store.recordGroup({ id: randomUUID(), at, requested: 1, members: [bob] })).rejects.toThrow()
      expect(await database.waitlistGroup.count()).toBe(1)
    })
  })

  it('says whether an account may be removed: it waits, holds no role and has no bot', async () => {
    expect(await store.isRemovable(bob)).toBe(true)
    expect(await store.isRemovable(ann)).toBe(false)
    expect(await store.isRemovable(eve)).toBe(false)
    expect(await store.isRemovable(randomUUID())).toBe(false)
  })

  it('deletes a waiting account with its sessions, and no account that is active, blocked, an admin, or has a bot', async () => {
    await database.session.create({
      data: {
        id: randomUUID(),
        secretDigest: 'digest',
        userId: bob,
        device: 'a phone',
        accessToken: 'a',
        refreshToken: 'r',
        createdAt: at,
        lastUsedAt: at,
        expiresAt: at
      }
    })
    expect(await store.removeWaiting(bob)).toBe(true)
    expect(await database.user.findUnique({ where: { id: bob } })).toBeNull()
    expect(await database.session.count({ where: { userId: bob } })).toBe(0)
    expect(await store.removeWaiting(bob)).toBe(false)

    expect(await store.removeWaiting(ann)).toBe(false)
    expect(await store.removeWaiting(eve)).toBe(false)

    await database.userRole.create({ data: { userId: cy, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: at } })
    expect(await store.isRemovable(cy)).toBe(false)
    expect(await store.removeWaiting(cy)).toBe(false)

    await database.bot.create({
      data: {
        id: randomUUID(),
        userId: dee,
        name: 'a bot',
        state: 'paused',
        version: 1,
        createdAt: at,
        updatedAt: at
      }
    })
    expect(await store.isRemovable(dee)).toBe(false)
    expect(await store.removeWaiting(dee)).toBe(false)
    expect(await database.user.count()).toBe(4)
  })
})
