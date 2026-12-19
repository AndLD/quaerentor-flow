import { randomUUID } from 'node:crypto'
import { PrismaAdminPostStore } from '../../src/admin-bots/infrastructure/prisma-admin-post-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the posts of every bot in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaAdminPostStore
  const day = (date: number): Date => new Date(Date.UTC(2026, 11, date, 10))
  const [ann, bob] = [randomUUID(), randomUUID()]
  const [news, deleted] = [randomUUID(), randomUUID()]
  const [older, newer, rejected, ofDeleted] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]

  async function run(id: string, botId: string, userId: string, at: Date, state: string): Promise<void> {
    await database.run.create({
      data: { id, botId, userId, botVersion: 1, trigger: 'schedule', state, stages: {}, createdAt: at, updatedAt: at }
    })
  }

  async function delivery(runId: string, botId: string, destinationId: string, chat: string, at: Date): Promise<void> {
    await database.delivery.create({
      data: {
        runId,
        destinationId,
        botId,
        chat,
        messages: [],
        state: 'delivered',
        deliveredAt: at,
        createdAt: at,
        updatedAt: at
      }
    })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('admin_post_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaAdminPostStore(database)
    for (const [id, email] of [
      [ann, 'ann@example.com'],
      [bob, 'bob@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: day(1) } })
    }
    for (const [id, userId, name, deletedAt] of [
      [news, ann, 'News 100%', null],
      [deleted, bob, 'Gone', day(9)]
    ] as const) {
      await database.bot.create({
        data: { id, userId, name, state: 'active', version: 1, createdAt: day(1), updatedAt: day(1), deletedAt }
      })
    }
    await run(older, news, ann, day(2), 'published')
    await run(newer, news, ann, day(5), 'published')
    await run(rejected, news, ann, day(6), 'rejected')
    await run(ofDeleted, deleted, bob, day(3), 'published')
    await delivery(older, news, 'main', '@news', day(2))
    await delivery(newer, news, 'main', '@news', day(5))
    await delivery(newer, news, 'second', '@more', day(5))
    await delivery(ofDeleted, deleted, 'main', '@gone', day(3))
    await database.delivery.update({
      where: { runId_destinationId: { runId: older, destinationId: 'main' } },
      data: { state: 'deleted', deletedAt: day(7), error: 'gone' }
    })
    await database.runCandidate.create({
      data: {
        runId: newer,
        position: 0,
        topicId: 't',
        query: 'q',
        title: 't',
        link: 'https://a.example/1',
        source: 'a.example',
        summary: '',
        publishedAt: day(5),
        foundBy: [],
        fate: 'taken'
      }
    })
    await database.item.create({
      data: {
        id: randomUUID(),
        botId: news,
        runId: newer,
        title: 't',
        link: 'https://a.example/1',
        normalizedLink: 'a.example/1',
        source: 'a.example',
        summary: '',
        publishedAt: day(5),
        foundBy: [],
        topicId: 't',
        importance: 1,
        createdAt: day(5)
      }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists a post once a run, the newest first, with its channels, and no post of a deleted bot', async () => {
    const posts = await store.page('', null, 10)

    expect(posts.map((post) => post.runId)).toEqual([newer, older])
    expect(posts[0]).toMatchObject({ botId: news, botName: 'News 100%', ownerEmail: 'ann@example.com', at: day(5) })
    expect(posts[0]?.destinations).toEqual([
      { destinationId: 'main', chat: '@news', state: 'delivered', error: null },
      { destinationId: 'second', chat: '@more', state: 'delivered', error: null }
    ])
    expect(posts[1]?.destinations[0]).toMatchObject({ state: 'deleted', error: 'gone' })
    expect((await store.page('', { at: day(5), runId: newer }, 10)).map((post) => post.runId)).toEqual([older])
    expect(await store.page('', null, 1)).toHaveLength(1)
  })

  it('finds by the bot’s name, the owner’s email, or an id of the bot or the run, reading signs as they are', async () => {
    for (const [search, found] of [
      ['news 100%', 2],
      ['ANN@', 2],
      [news, 2],
      [older, 1],
      ['bob@', 0],
      ['%', 2],
      ['_', 0]
    ] as const) {
      expect([search, (await store.page(search, null, 10)).length]).toEqual([search, found])
    }
  })

  it('counts what happened since a moment as the stored runs have it, a post once however many channels', async () => {
    expect(await store.countsSince(day(1))).toEqual({ found: 1, taken: 1, published: 3, rejected: 1, deleted: 1 })
    expect(await store.countsSince(day(5))).toEqual({ found: 1, taken: 1, published: 1, rejected: 1, deleted: 1 })
    expect(await store.channelsSince(day(3))).toEqual([
      { chat: '@gone', published: 1, deleted: 0 },
      { chat: '@more', published: 1, deleted: 0 },
      { chat: '@news', published: 1, deleted: 1 }
    ])
  })

  it('knows whose a bot is, unless it was deleted', async () => {
    expect(await store.ownerOf(news)).toBe(ann)
    expect(await store.ownerOf(deleted)).toBeNull()
  })
})
