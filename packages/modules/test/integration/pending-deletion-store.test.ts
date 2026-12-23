import { randomUUID } from 'node:crypto'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/domain/role.js'
import { PrismaPendingDeletionStore } from '../../src/admin-users/infrastructure/prisma-pending-deletion-store.js'
import { PrismaUserAdminStore } from '../../src/admin-users/infrastructure/prisma-user-admin-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the pending deletions and the identities of the users in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  const at = new Date('2026-12-17T10:00:00Z')
  const day = (n: number): Date => new Date(at.getTime() + n * 86_400_000)
  const ann = randomUUID()
  const bob = randomUUID()
  const cy = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('pending_deletions')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    for (const [id, email, name, subject, googleOnly] of [
      [ann, 'ann@example.com', 'Ann', 'sub-ann', false],
      [bob, null, null, null, false],
      [cy, 'cy@example.com', null, 'sub-cy', true]
    ] as const) {
      await database.user.create({
        data: { id, email, name, subject, googleOnly, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists the deletions that wait, the earliest erasure first, with their users and whether they hold a role', async () => {
    await database.accountDeletion.create({ data: { userId: ann, requestedAt: at, eraseAt: day(30) } })
    await database.accountDeletion.create({ data: { userId: bob, requestedAt: day(1), eraseAt: day(2) } })
    await database.userRole.create({ data: { userId: ann, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: at } })
    const store = new PrismaPendingDeletionStore(database)

    expect(await store.list()).toEqual([
      { userId: bob, email: null, name: null, requestedAt: day(1), eraseAt: day(2), admin: false },
      { userId: ann, email: 'ann@example.com', name: 'Ann', requestedAt: at, eraseAt: day(30), admin: true }
    ])
    expect(await store.find(ann)).toMatchObject({ userId: ann, admin: true })
    expect(await store.find(cy)).toBeNull()
  })

  it('tells how the provider knows a user, and nothing for a user who is not there', async () => {
    const store = new PrismaUserAdminStore(database)

    expect(await store.identityOf(ann)).toEqual({ subject: 'sub-ann', googleOnly: false, admin: true })
    expect(await store.identityOf(bob)).toEqual({ subject: null, googleOnly: false, admin: false })
    expect(await store.identityOf(cy)).toEqual({ subject: 'sub-cy', googleOnly: true, admin: false })
    expect(await store.identityOf(randomUUID())).toBeNull()
  })
})
