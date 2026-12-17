import { randomUUID } from 'node:crypto'
import { PrismaBotAdminStore } from '../../src/admin-bots/infrastructure/prisma-bot-admin-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the bots of every user in the store, for the admin area', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaBotAdminStore
  const at = new Date('2026-12-17T10:00:00Z')
  const minute = (n: number): Date => new Date(at.getTime() + n * 60_000)
  const ann = randomUUID()
  const bob = randomUUID()
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as [string, string, string, string]

  beforeAll(async () => {
    const test = await createTestDatabase('bot_admin_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaBotAdminStore(database)
    for (const [id, email] of [
      [ann, 'Ann@Example.com'],
      [bob, null]
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'UTC', createdAt: at } })
    }
    const bots = [
      [ids[0], ann, 'News 100%', 'active', null, 1, false],
      [ids[1], ann, 'Sport', 'paused', 'blocked', 2, false],
      [ids[2], bob, 'Weather', 'paused', 'nonsense', 3, false],
      [ids[3], bob, 'Gone', 'active', null, 4, true]
    ] as const
    for (const [id, userId, name, state, pauseReason, n, deleted] of bots) {
      await database.bot.create({
        data: {
          id,
          userId,
          name,
          state,
          pauseReason,
          version: 1,
          createdAt: minute(n),
          updatedAt: minute(n),
          deletedAt: deleted ? at : null
        }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists the bots that are not deleted, the newest first, a page after a position', async () => {
    const first = await store.page('', null, 2)
    expect(first.map(({ name }) => name)).toEqual(['Weather', 'Sport'])
    const rest = await store.page('', { createdAt: first[1]?.createdAt ?? at, id: first[1]?.id ?? '' }, 5)
    expect(rest.map(({ name }) => name)).toEqual(['News 100%'])
  })

  it("finds by part of a name or of the owner's email, by an id of the bot or of the owner, and takes % as a character", async () => {
    expect((await store.page('sport', null, 5)).map(({ name }) => name)).toEqual(['Sport'])
    expect((await store.page('ANN@exa', null, 5)).map(({ name }) => name)).toEqual(['Sport', 'News 100%'])
    expect((await store.page(ids[2], null, 5)).map(({ name }) => name)).toEqual(['Weather'])
    expect((await store.page(bob, null, 5)).map(({ name }) => name)).toEqual(['Weather'])
    expect((await store.page('100%', null, 5)).map(({ name }) => name)).toEqual(['News 100%'])
    expect(await store.page('%', null, 5)).toHaveLength(1)
  })

  it('reads a bot with its owner and the reason of its pause, an unknown reason as none, and no deleted bot', async () => {
    expect(await store.find(ids[1])).toMatchObject({
      name: 'Sport',
      state: 'paused',
      pauseReason: 'blocked',
      ownerId: ann,
      ownerEmail: 'Ann@Example.com',
      runnerGroup: 'default'
    })
    expect(await store.find(ids[2])).not.toHaveProperty('pauseReason')
    expect(await store.find(ids[3])).toBeNull()
    expect(await store.find(randomUUID())).toBeNull()
  })
})
