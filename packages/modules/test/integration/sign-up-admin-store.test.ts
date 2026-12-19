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
