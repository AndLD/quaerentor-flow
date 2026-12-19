import { randomUUID } from 'node:crypto'
import { PERMISSION, PERMISSIONS } from '@quaerentor/contracts'
import { ROLE_WRITE_FAILURE } from '../../src/access/application/role-repository.js'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/domain/role.js'
import { PrismaRoleRepository } from '../../src/access/infrastructure/prisma-role-repository.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the roles in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let roles: PrismaRoleRepository
  const at = new Date('2026-12-17T10:00:00Z')
  const ann = randomUUID()
  const bob = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('role_repository')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    roles = new PrismaRoleRepository(database)
  })

  beforeEach(async () => {
    await database.user.deleteMany()
    await database.role.deleteMany({ where: { builtIn: false } })
    for (const [id, email] of [
      [ann, 'Ann@Example.com'],
      [bob, 'bob@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at } })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has the super-admin role from the migration, with every permission of the catalog', async () => {
    // A permission added to the catalog without its migration fails here
    expect(await roles.byId(SUPER_ADMIN_ROLE_ID)).toEqual({
      id: SUPER_ADMIN_ROLE_ID,
      name: 'super-admin',
      permissions: PERMISSIONS,
      builtIn: true,
      holders: 0
    })
  })

  it('makes, renames, lists and deletes a role, and refuses a name another role has', async () => {
    const made = await roles.create(randomUUID(), { name: 'support', permissions: [PERMISSION.UsersView] }, at)
    if (typeof made === 'string') throw new Error(made)

    expect(made).toMatchObject({ name: 'support', permissions: [PERMISSION.UsersView], builtIn: false, holders: 0 })
    expect(await roles.create(randomUUID(), { name: 'support', permissions: [] }, at)).toBe(
      ROLE_WRITE_FAILURE.NameTaken
    )
    expect(await roles.update(made.id, { name: 'super-admin', permissions: [] }, PERMISSIONS)).toBe(
      ROLE_WRITE_FAILURE.NameTaken
    )
    expect(await roles.update(made.id, { name: 'x', permissions: [] }, [PERMISSION.BotsView])).toBe(
      ROLE_WRITE_FAILURE.NotHeld
    )
    expect(await roles.update(randomUUID(), { name: 'x', permissions: [] }, PERMISSIONS)).toBe(
      ROLE_WRITE_FAILURE.NotFound
    )
    expect(
      await roles.update(made.id, { name: 'helpers', permissions: [PERMISSION.BotsView] }, PERMISSIONS)
    ).toMatchObject({
      name: 'helpers',
      permissions: [PERMISSION.BotsView]
    })
    expect((await roles.list()).map((role) => role.name)).toEqual(['super-admin', 'helpers'])
    expect(await roles.delete(made.id, PERMISSIONS)).toBe(true)
    expect(await roles.delete(made.id, PERMISSIONS)).toBe(ROLE_WRITE_FAILURE.NotFound)
  })

  it('never writes or deletes the super-admin role, whoever asks', async () => {
    expect(await roles.update(SUPER_ADMIN_ROLE_ID, { name: 'mine', permissions: [] }, PERMISSIONS)).toBe(
      ROLE_WRITE_FAILURE.NotFound
    )
    expect(await roles.delete(SUPER_ADMIN_ROLE_ID, PERMISSIONS)).toBe(ROLE_WRITE_FAILURE.NotFound)
    expect((await roles.byId(SUPER_ADMIN_ROLE_ID))?.permissions).toEqual(PERMISSIONS)
  })

  it('gives roles once, reads them at each call, and takes them with the role or the user', async () => {
    const made = await roles.create(randomUUID(), { name: 'support', permissions: [PERMISSION.UsersView] }, at)
    if (typeof made === 'string') throw new Error(made)
    await roles.grant(ann, made.id, bob, at, PERMISSIONS)
    await roles.grant(ann, made.id, bob, at, PERMISSIONS)
    await roles.grantFirst(ann, SUPER_ADMIN_ROLE_ID, at)

    expect((await roles.rolesOf(ann)).map((role) => role.name)).toEqual(['super-admin', 'support'])
    expect(await roles.admin(ann)).toEqual({
      id: ann,
      email: 'Ann@Example.com',
      name: null,
      authenticator: false,
      roles: [
        { id: SUPER_ADMIN_ROLE_ID, name: 'super-admin' },
        { id: made.id, name: 'support' }
      ]
    })
    expect((await roles.admins()).map((admin) => admin.id)).toEqual([ann])
    await new PrismaUserRepository(database).recordAuthenticator(ann, true)
    expect((await roles.admin(ann))?.authenticator).toBe(true)
    expect(await roles.admin(randomUUID())).toBeNull()

    await roles.delete(made.id, PERMISSIONS)
    expect((await roles.rolesOf(ann)).map((role) => role.name)).toEqual(['super-admin'])
    await database.user.delete({ where: { id: ann } })
    expect((await roles.byId(SUPER_ADMIN_ROLE_ID))?.holders).toBe(0)
  })

  it('finds the users of an email whatever its case', async () => {
    expect((await roles.usersOf('ann@example.com')).map((user) => user.id)).toEqual([ann])
    expect(await roles.usersOf('zoe@example.com')).toEqual([])
  })

  it('keeps the last holder of the super-admin role, even when two take it from each other at once', async () => {
    await roles.grantFirst(ann, SUPER_ADMIN_ROLE_ID, at)
    await roles.grant(bob, SUPER_ADMIN_ROLE_ID, ann, at, PERMISSIONS)

    const both = await Promise.all([
      roles.revoke(ann, SUPER_ADMIN_ROLE_ID, PERMISSIONS),
      roles.revoke(bob, SUPER_ADMIN_ROLE_ID, PERMISSIONS)
    ])

    expect(both.sort()).toEqual([ROLE_WRITE_FAILURE.LastHolder, true].sort())
    expect((await roles.byId(SUPER_ADMIN_ROLE_ID))?.holders).toBe(1)
    // A role that need not keep one goes from its last holder, and taking one not held changes nothing
    const made = await roles.create(randomUUID(), { name: 'support', permissions: [PERMISSION.UsersView] }, at)
    if (typeof made === 'string') throw new Error(made)
    await roles.grant(ann, made.id, bob, at, [PERMISSION.UsersView])
    expect(await roles.revoke(ann, made.id, [])).toBe(ROLE_WRITE_FAILURE.NotHeld)
    expect(await roles.revoke(ann, made.id, [PERMISSION.UsersView])).toBe(true)
    expect(await roles.revoke(ann, made.id, [PERMISSION.UsersView])).toBe(true)
    expect((await roles.byId(made.id))?.holders).toBe(0)
  })

  it('gives the first holder of a role once, even when two ask at once, and gives no role whose permissions are not held', async () => {
    const both = await Promise.all([
      roles.grantFirst(ann, SUPER_ADMIN_ROLE_ID, at),
      roles.grantFirst(bob, SUPER_ADMIN_ROLE_ID, at)
    ])

    expect(both.filter(Boolean)).toHaveLength(1)
    expect((await roles.byId(SUPER_ADMIN_ROLE_ID))?.holders).toBe(1)
    expect(await roles.grant(ann, SUPER_ADMIN_ROLE_ID, bob, at, [PERMISSION.UsersView])).toBe(
      ROLE_WRITE_FAILURE.NotHeld
    )
    expect(await roles.grant(ann, randomUUID(), bob, at, PERMISSIONS)).toBe(ROLE_WRITE_FAILURE.NotFound)
  })

  it('passes on an error of the store that is no refusal', async () => {
    // PostgreSQL keeps no NUL in a text, and no id that is not a UUID
    const made = await roles.create(randomUUID(), { name: 'support', permissions: [] }, at)
    if (typeof made === 'string') throw new Error(made)

    await expect(roles.create(randomUUID(), { name: 'a\u0000b', permissions: [] }, at)).rejects.toThrow()
    await expect(roles.update(made.id, { name: 'a\u0000b', permissions: [] }, PERMISSIONS)).rejects.toThrow()
    await expect(roles.delete('not-an-id', PERMISSIONS)).rejects.toThrow()
  })

  it('gives nothing for a stored name the catalog no longer has', async () => {
    const id = randomUUID()
    await database.role.create({ data: { id, name: 'old', permissions: ['users.view', 'gone.away'], createdAt: at } })

    expect((await roles.byId(id))?.permissions).toEqual([PERMISSION.UsersView])
  })
})
