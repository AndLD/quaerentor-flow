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
