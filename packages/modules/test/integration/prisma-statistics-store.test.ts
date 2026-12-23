import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaStatisticsStore } from '../../src/publishing/infrastructure/prisma-statistics-store.js'
import { createTestDatabase } from './support/test-database.js'

describe('the counts of the posts in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaStatisticsStore
  const day = (date: number): Date => new Date(Date.UTC(2026, 11, date, 10))
  const [ann, bob] = [randomUUID(), randomUUID()]
  const [news, deleted, others] = [randomUUID(), randomUUID(), randomUUID()]
  const [older, newer, rejected, ofDeleted, ofOthers, preview, rejectedPreview] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID()
  ]

  async function run(
    id: string,
    botId: string,
    userId: string,
    at: Date,
    state: string,
    trigger = 'schedule'
  ): Promise<void> {
    await database.run.create({
      data: { id, botId, userId, botVersion: 1, trigger, state, stages: {}, createdAt: at, updatedAt: at }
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

  async function found(runId: string, botId: string, link: string, taken: boolean, at: Date): Promise<void> {
    await database.runCandidate.create({
      data: {
        runId,
        position: Number(link.at(-1)),
        topicId: 't',
        query: 'q',
        title: 't',
        link,
        source: 'a.example',
        summary: '',
        publishedAt: at,
        foundBy: [],
        fate: taken ? 'taken' : 'dropped'
      }
    })
    if (taken)
      await database.item.create({
        data: {
          id: randomUUID(),
          botId,
          runId,
          title: 't',
          link,
          normalizedLink: link,
          source: 'a.example',
          summary: '',
          publishedAt: at,
          foundBy: [],
          topicId: 't',
          importance: 1,
          createdAt: at
        }
      })
  }

  beforeAll(async () => {
    const test = await createTestDatabase('statistics_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaStatisticsStore(database)
    for (const [id, email] of [
      [ann, 'ann@example.com'],
      [bob, 'bob@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: day(1) } })
    }
    for (const [id, userId, name, deletedAt] of [
      [news, ann, 'News', null],
      [deleted, bob, 'Gone', day(9)],
      [others, bob, 'Others', null]
    ] as const) {
      await database.bot.create({
        data: { id, userId, name, state: 'active', version: 1, createdAt: day(1), updatedAt: day(1), deletedAt }
      })
    }
    await run(older, news, ann, day(2), 'published')
    await run(newer, news, ann, day(5), 'published')
    await run(rejected, news, ann, day(6), 'rejected')
    await run(ofDeleted, deleted, bob, day(3), 'published')
    await run(ofOthers, others, bob, day(5), 'published')
    await run(preview, news, ann, day(5), 'published', 'preview')
    await run(rejectedPreview, news, ann, day(5), 'rejected', 'preview')
    await delivery(older, news, 'main', '@news', day(2))
    await delivery(newer, news, 'main', '@news', day(5))
    await delivery(newer, news, 'second', '@more', day(5))
    await delivery(ofDeleted, deleted, 'main', '@gone', day(3))
    await delivery(ofOthers, others, 'main', '@others', day(5))
    await database.delivery.update({
      where: { runId_destinationId: { runId: older, destinationId: 'main' } },
      data: { state: 'deleted', deletedAt: day(7), error: 'gone' }
    })
    await found(newer, news, 'a.example/1', true, day(5))
    await found(newer, news, 'a.example/2', false, day(5))
    await found(ofOthers, others, 'b.example/1', true, day(5))
    await found(ofOthers, others, 'b.example/2', true, day(5))
    await found(preview, news, 'c.example/1', false, day(5))
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts what happened since a moment as the stored runs have it, a post once however many channels', async () => {
    expect(await store.countsSince(day(1), null)).toEqual({ found: 4, taken: 3, published: 4, rejected: 1, deleted: 1 })
    expect(await store.countsSince(day(5), null)).toEqual({ found: 4, taken: 3, published: 2, rejected: 1, deleted: 1 })
    expect(await store.channelsSince(day(3), null)).toEqual([
      { chat: '@gone', published: 1, deleted: 0 },
      { chat: '@more', published: 1, deleted: 0 },
      { chat: '@news', published: 1, deleted: 1 },
      { chat: '@others', published: 1, deleted: 0 }
    ])
  })

  it('counts one bot by itself: the bot of another user is not counted, and a preview finds nothing', async () => {
    expect(await store.countsSince(day(1), news)).toEqual({ found: 2, taken: 1, published: 2, rejected: 1, deleted: 1 })
    expect(await store.countsSince(day(1), others)).toEqual({
      found: 2,
      taken: 2,
      published: 1,
      rejected: 0,
      deleted: 0
    })
    expect(await store.channelsSince(day(1), news)).toEqual([
      { chat: '@more', published: 1, deleted: 0 },
      { chat: '@news', published: 2, deleted: 1 }
    ])
    expect(await store.channelsSince(day(1), randomUUID())).toEqual([])
  })
})
