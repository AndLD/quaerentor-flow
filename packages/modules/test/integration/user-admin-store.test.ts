import { randomUUID } from 'node:crypto'
import { PrismaUserAdminStore } from '../../src/admin-users/infrastructure/prisma-user-admin-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { SUPER_ADMIN_ROLE_ID } from '../../src/access/domain/role.js'
import { createTestDatabase } from './support/test-database.js'

describe('the users of the admin area in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaUserAdminStore
  const at = new Date('2026-12-17T10:00:00Z')
  const minute = (n: number): Date => new Date(at.getTime() + n * 60_000)
  const ann = randomUUID()
  const bob = randomUUID()
  const cy = randomUUID()
  const dee = randomUUID()

  const bot = (
    userId: string,
    state: string,
    extra: { deleted?: boolean; pauseReason?: string } = {}
  ): Promise<unknown> =>
    database.bot.create({
      data: {
        id: randomUUID(),
        userId,
        name: `${state} bot`,
        state,
        pauseReason: extra.pauseReason ?? null,
        version: 1,
        createdAt: at,
        updatedAt: at,
        deletedAt: extra.deleted ? at : null
      }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('user_admin_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaUserAdminStore(database)
  })

  beforeEach(async () => {
    await database.bot.deleteMany()
    await database.userRole.deleteMany()
    await database.user.deleteMany()
    for (const [n, id, email, name, access] of [
      [1, ann, 'Ann@Example.com', 'Ann Lee', 'active'],
      [2, bob, 'bob@example.com', null, 'active'],
      [3, cy, 'cy@example.org', 'Cy 100%', 'waiting'],
      [4, dee, null, null, 'blocked']
    ] as const) {
      await database.user.create({
        data: { id, email, name, access, language: 'en', timeZone: 'Europe/Kyiv', createdAt: minute(n) }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists the users the newest first, in pages that follow one another by a position', async () => {
    const first = await store.page('', null, 2)
    expect(first.map(({ id }) => id)).toEqual([dee, cy])
    expect(first[1]).toMatchObject({ email: 'cy@example.org', access: 'waiting', plan: 'free', admin: false })

    const last = first.at(-1)
    const second = await store.page('', last ?? null, 2)
    expect(second.map(({ id }) => id)).toEqual([bob, ann])
    expect(await store.page('', second.at(-1) ?? null, 2)).toEqual([])
  })

  it('pages through a search with its position, and does not block a user who holds a role', async () => {
    const found = await store.page('example.com', null, 1)
    expect(found.map(({ id }) => id)).toEqual([bob])
    expect((await store.page('example.com', found[0] ?? null, 5)).map(({ id }) => id)).toEqual([ann])

    await database.userRole.create({ data: { userId: ann, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: at } })
    expect(await store.block(ann, at)).toBe(false)
    expect((await store.find(ann))?.user.access).toBe('active')
  })

  it('breaks a tie of two users made at the same time by the id', async () => {
    const twin = randomUUID()
    await database.user.create({
      data: { id: twin, email: 'twin@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: minute(4) }
    })
    const [higher, lower] = [twin, dee].sort().reverse()

    const all = await store.page('', null, 10)

    expect(all.slice(0, 2).map(({ id }) => id)).toEqual([higher, lower])
    expect((await store.page('', all[0] ?? null, 10))[0]?.id).toBe(lower)
  })

  it('finds a user by part of their email or name in any case, or by their id, and takes a wildcard for a character', async () => {
    expect((await store.page('EXAMPLE.COM', null, 10)).map(({ id }) => id)).toEqual([bob, ann])
    expect((await store.page('lee', null, 10)).map(({ id }) => id)).toEqual([ann])
    expect((await store.page(dee, null, 10)).map(({ id }) => id)).toEqual([dee])
    expect((await store.page('100%', null, 10)).map(({ id }) => id)).toEqual([cy])
    expect((await store.page('%', null, 10)).map(({ id }) => id)).toEqual([cy])
    expect(await store.page('_', null, 10)).toEqual([])
    expect(await store.page('zzz', null, 10)).toEqual([])
  })

  it('shows that a user holds a role, and reads a user with their bots that are not deleted', async () => {
    await database.userRole.create({ data: { userId: ann, roleId: SUPER_ADMIN_ROLE_ID, grantedAt: at } })
    await bot(ann, 'active')
    await bot(ann, 'paused', { pauseReason: 'failures' })
    await bot(ann, 'active', { deleted: true })

    const found = await store.find(ann)

    expect(found?.user).toMatchObject({ id: ann, admin: true, access: 'active' })
    expect(found?.bots.map(({ state, pauseReason }) => [state, pauseReason])).toEqual(
      expect.arrayContaining([
        ['active', undefined],
        ['paused', 'failures']
      ])
    )
    expect(found?.bots).toHaveLength(2)
    expect(await store.find(randomUUID())).toBeNull()
  })

  it('blocks an active user and pauses their active bots, and nothing else', async () => {
    await bot(ann, 'active')
    await bot(ann, 'paused', { pauseReason: 'user' })
    await bot(ann, 'active', { deleted: true })
    await bot(bob, 'active')

    expect(await store.block(ann, minute(9))).toBe(true)

    const blocked = await store.find(ann)
    expect(blocked?.user.access).toBe('blocked')
    expect(blocked?.bots.map(({ state, pauseReason }) => [state, pauseReason]).sort()).toEqual([
      ['paused', 'blocked'],
      ['paused', 'user']
    ])
    expect(blocked?.bots.find(({ pauseReason }) => pauseReason === 'blocked')?.updatedAt).toEqual(minute(9))
    expect((await store.find(bob))?.bots[0]?.state).toBe('active')
    expect(await database.bot.count({ where: { userId: ann, deletedAt: { not: null }, state: 'active' } })).toBe(1)
  })

  it('does not block a user who is not active, or one who is not there', async () => {
    await bot(cy, 'active')

    expect(await store.block(cy, at)).toBe(false)
    expect(await store.block(dee, at)).toBe(false)
    expect(await store.block(randomUUID(), at)).toBe(false)
    expect((await store.find(cy))?.bots[0]?.state).toBe('active')
    expect((await store.find(cy))?.user.access).toBe('waiting')
  })

  it('unblocks a blocked user only, leaving their bots paused', async () => {
    await bot(ann, 'active')
    await store.block(ann, at)

    expect(await store.unblock(ann)).toBe(true)
    expect(await store.unblock(ann)).toBe(false)
    expect(await store.unblock(cy)).toBe(false)

    const found = await store.find(ann)
    expect(found?.user.access).toBe('active')
    expect(found?.bots[0]).toMatchObject({ state: 'paused', pauseReason: 'blocked' })
    expect((await store.find(cy))?.user.access).toBe('waiting')
  })

  it('closes the test mode for a user and opens it again, telling whether anything changed', async () => {
    expect((await store.find(ann))?.testClosed).toBe(false)
    expect(await store.setTestClosed(ann, true, at)).toBe(true)
    expect(await store.setTestClosed(ann, true, at)).toBe(false)
    expect((await store.find(ann))?.testClosed).toBe(true)
    expect(await store.setTestClosed(ann, false, at)).toBe(true)
    expect(await store.setTestClosed(ann, false, at)).toBe(false)
  })

  it('puts the bots of a user on the service’s keys and back, telling whether anything changed, and gives the signs of the countries', async () => {
    const before = await store.find(ann)
    expect(before).toMatchObject({ serviceKeys: false, timeZone: 'Europe/Kyiv', livesOutside: null })

    expect(await store.setServiceKeys(ann, true, at)).toBe(true)
    expect(await store.setServiceKeys(ann, true, at)).toBe(false)
    expect((await store.find(ann))?.serviceKeys).toBe(true)
    await database.testResidenceAnswer.create({ data: { userId: ann, outside: false, answeredAt: at } })
    expect((await store.find(ann))?.livesOutside).toBe(false)
    expect(await store.setServiceKeys(ann, false, at)).toBe(true)
    expect(await store.setServiceKeys(ann, false, at)).toBe(false)
    // A user who is not there is put nowhere
    expect(await store.setServiceKeys(randomUUID(), true, at)).toBe(false)
    expect(await database.serviceKeyUser.count()).toBe(0)
  })

  it('reads the right to publish with how many bots are switched in, and the reason only while the right is taken (task 25.7)', async () => {
    const live = randomUUID()
    const gone = randomUUID()
    for (const [id, deletedAt] of [
      [live, null],
      [gone, at]
    ] as const) {
      await database.bot.create({
        data: {
          id,
          userId: ann,
          name: 'Published',
          state: 'active',
          version: 1,
          createdAt: at,
          updatedAt: at,
          deletedAt
        }
      })
      await database.botProfile.create({ data: { botId: id, published: true, createdAt: at, updatedAt: at } })
    }

    expect((await store.find(ann))?.publishRight).toEqual({ mayPublish: true, reason: null, publishedBots: 1 })
    await database.user.update({ where: { id: ann }, data: { mayPublish: false, publishDeniedReason: 'Abuse' } })
    expect((await store.find(ann))?.publishRight).toEqual({ mayPublish: false, reason: 'Abuse', publishedBots: 1 })
    // A reason that stayed in the row after the right was given back is not told
    await database.user.update({ where: { id: ann }, data: { mayPublish: true } })
    expect((await store.find(ann))?.publishRight).toEqual({ mayPublish: true, reason: null, publishedBots: 1 })
  })
})
