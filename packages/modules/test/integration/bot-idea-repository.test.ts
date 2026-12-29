import { readFileSync } from 'node:fs'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import type { StoredIdea } from '../../src/bot-ideas/application/bot-idea-repository.js'
import { PrismaBotIdeaRepository } from '../../src/bot-ideas/infrastructure/prisma-bot-idea-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BEN = '00000000-0000-4000-8000-00000000000b'
const at = new Date('2026-12-21T10:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000
const LIMITS = { ideasPerUserADay: 2, ideasADay: 2 }

const id = (number: number): string => `00000000-0000-4000-8000-0000000001${String(number).padStart(2, '0')}`
const idea = (number: number, userId = ANN, ownKey = false): StoredIdea => ({
  id: id(number),
  userId,
  sentence: 'discounts on bikes',
  language: undefined,
  ownKey,
  maxTopics: 1
})

describe('the store of the sentences that bots are set up from', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaBotIdeaRepository

  beforeAll(async () => {
    const test = await createTestDatabase('bot_ideas')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    repository = new PrismaBotIdeaRepository(database)
    await createUser(database, ANN, at)
    await createUser(database, BEN, at)
  })

  afterEach(async () => {
    await database.botIdea.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps a request until it is answered, and gives it to its user alone', async () => {
    expect(await repository.add({ ...idea(1), language: 'uk' }, at, LIMITS)).toBeNull()
    expect(await repository.find(ANN, id(1))).toEqual({
      id: id(1),
      sentence: 'discounts on bikes',
      state: 'thinking'
    })
    expect(await repository.find(BEN, id(1))).toBeNull()
    // Of two deliveries of its job at once, one takes it
    const taken = await Promise.all([repository.take(id(1)), repository.take(id(1))])
    expect(taken.filter((each) => each !== null)).toEqual([{ ...idea(1), language: 'uk' }])

    await repository.decide(id(1), { state: 'question', question: { text: 'What?', examples: ['space'] } })
    expect(await repository.take(id(1))).toBeNull()
    expect(await repository.find(ANN, id(1))).toMatchObject({
      state: 'question',
      question: { text: 'What?', examples: ['space'] }
    })
  })

  it('takes a user no more requests than the day allows, and counts none of a day ago', async () => {
    await repository.add(idea(1, ANN, true), at, LIMITS)
    await repository.add(idea(2, ANN, true), at, LIMITS)
    expect(await repository.add(idea(3, ANN, true), at, LIMITS)).toBe('user')

    const later = new Date(at.getTime() + DAY_MS)
    expect(await repository.add(idea(3, ANN, true), later, LIMITS)).toBeNull()
    // The sentences of a day ago are kept no longer
    expect(await database.botIdea.count()).toBe(1)
  })

  describe('the window of 24 hours from the first request (I-237)', () => {
    const hours = (count: number): Date => new Date(at.getTime() + count * 60 * 60 * 1000)
    const standing = (userId: string, when: Date): ReturnType<typeof repository.standing> =>
      repository.standing(userId, when, LIMITS)

    it('is none before a request, and begins with the first one, whatever follows', async () => {
      expect(await standing(ANN, at)).toEqual({ used: 0, startedAt: null, endsAt: null, serviceFull: false })
      await repository.add(idea(1, ANN, true), at, LIMITS)
      await repository.add(idea(2, ANN, true), hours(9), LIMITS)
      expect(await standing(ANN, hours(10))).toMatchObject({ used: 2, startedAt: at, endsAt: hours(24) })
      expect(
        (await database.botIdea.findMany({ select: { windowStart: true } })).map((row) => row.windowStart)
      ).toEqual([at, at])
    })

    it('gives all back at its end, the later request too, which a rolling count would hold for 9 hours more', async () => {
      await repository.add(idea(1, ANN, true), at, LIMITS)
      await repository.add(idea(2, ANN, true), hours(9), LIMITS)
      const justBefore = new Date(hours(24).getTime() - 1)
      expect(await repository.add(idea(3, ANN, true), justBefore, LIMITS)).toBe('user')
      expect(await standing(ANN, justBefore)).toMatchObject({ used: 2 })

      expect(await standing(ANN, hours(24))).toMatchObject({ used: 0, startedAt: null })
      expect(await repository.add(idea(3, ANN, true), hours(24), LIMITS)).toBeNull()
      expect(await repository.add(idea(4, ANN, true), hours(25), LIMITS)).toBeNull()
      // The next window began with the next request, and ends a day after it
      expect(await standing(ANN, hours(26))).toMatchObject({ used: 2, startedAt: hours(24), endsAt: hours(48) })
      expect(await repository.add(idea(5, ANN, true), hours(26), LIMITS)).toBe('user')
    })

    it('counts none of another user, and the requests of the service', async () => {
      await repository.add(idea(1, BEN), at, LIMITS)
      await repository.add(idea(2, BEN), at, LIMITS)
      expect(await standing(ANN, hours(1))).toMatchObject({ used: 0, startedAt: null, serviceFull: true })
      expect(await standing(BEN, hours(1))).toMatchObject({ used: 2, serviceFull: true })
      expect(await repository.add(idea(3, ANN, true), hours(1), LIMITS)).toBeNull()
      // A day of the service is rolling still: it is not given back with the window of its user
      expect(await standing(BEN, hours(25))).toMatchObject({ used: 0, serviceFull: false })
    })

    it("holds the service's day by the requests of the last 24 hours, not by the window of any user", async () => {
      await repository.add(idea(1, ANN), at, LIMITS)
      await repository.add(idea(2, BEN), hours(5), LIMITS)
      expect((await standing(ANN, hours(6))).serviceFull).toBe(true)
      expect((await standing(ANN, hours(24))).serviceFull).toBe(false)
    })

    it('passes the limit by no two requests at once, one of them opening the window', async () => {
      const all = await Promise.all([1, 2, 3, 4].map((number) => repository.add(idea(number, ANN, true), at, LIMITS)))
      expect(all.filter((full) => full === null)).toHaveLength(2)
      expect(await standing(ANN, at)).toMatchObject({ used: 2, startedAt: at })
    })

    it('counts a request of the release before, which names no window, by when it was made', async () => {
      await repository.add(idea(1, ANN, true), at, LIMITS)
      await database.botIdea.updateMany({ data: { windowStart: null } })
      expect(await standing(ANN, hours(2))).toMatchObject({ used: 1, startedAt: at })
      expect(await standing(ANN, hours(24))).toMatchObject({ used: 0 })
    })

    it('brings the requests of the last day into one window of their user, as the migration does, and no one gets fewer', async () => {
      const now = new Date()
      const ago = (count: number): Date => new Date(now.getTime() - count * 60 * 60 * 1000)
      for (const [number, userId, when] of [
        [1, ANN, ago(20)],
        [2, ANN, ago(3)],
        [3, BEN, ago(1)],
        [4, BEN, ago(30)]
      ] as const) {
        await database.botIdea.create({
          data: { ...idea(number, userId, true), language: null, state: 'ready', createdAt: when }
        })
      }
      const migration = readFileSync(
        new URL('../../prisma/migrations/20270105120000_idea_window/migration.sql', import.meta.url),
        'utf8'
      )
      await database.$executeRawUnsafe(migration.slice(migration.indexOf('-- Backfill')))
      const windows = await database.botIdea.findMany({ orderBy: { id: 'asc' }, select: { windowStart: true } })
      expect(windows.map((row) => row.windowStart?.getTime())).toEqual([
        ago(20).getTime(),
        ago(20).getTime(),
        ago(1).getTime(),
        undefined
      ])
      // The rolling count gave Ann 2 requests until 20 hours from now less 4, and the window gives her the same until it ends 4 hours from now
      expect(await standing(ANN, now)).toMatchObject({
        used: 2,
        endsAt: new Date(ago(20).getTime() + 24 * 60 * 60 * 1000)
      })
      expect(await standing(BEN, now)).toMatchObject({ used: 1 })
    })
  })

  it("takes no more requests on the service's keys than the day allows, but still those on a user's own", async () => {
    await repository.add(idea(1, ANN), at, LIMITS)
    await repository.add(idea(2, BEN), at, LIMITS)
    expect(await repository.add(idea(3, BEN), at, LIMITS)).toBe('service')
    expect(await repository.add(idea(3, BEN, true), at, LIMITS)).toBeNull()
  })

  it('passes no limit by requests made at once', async () => {
    const all = await Promise.all([1, 2, 3, 4].map((number) => repository.add(idea(number), at, LIMITS)))
    expect(all.filter((full) => full === null)).toHaveLength(2)
  })

  it('deletes the requests of a day ago, and no newer one', async () => {
    await repository.add(idea(1), at, LIMITS)
    await repository.add(idea(2, BEN), new Date(at.getTime() + 1000), LIMITS)
    await repository.prune(new Date(at.getTime() + DAY_MS))
    expect(await database.botIdea.findMany({ select: { id: true } })).toEqual([{ id: id(2) }])
  })

  it("is in the user's export, the sentence and when it was asked", async () => {
    await repository.add(idea(1), at, LIMITS)
    expect(await new PrismaDataExportReader(database).read(ANN, at)).toMatchObject({
      botIdeas: [{ askedAt: at.toISOString(), sentence: 'discounts on bikes' }]
    })
    await database.botIdea.deleteMany()
    expect(await new PrismaDataExportReader(database).read(ANN, at)).not.toHaveProperty('botIdeas')
  })

  it('erases the requests with their account', async () => {
    await repository.add(idea(1, BEN), at, LIMITS)
    await database.user.delete({ where: { id: BEN } })
    expect(await database.botIdea.count()).toBe(0)
    await createUser(database, BEN, at)
  })
})
