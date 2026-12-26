import { randomUUID } from 'node:crypto'
import { BOT_REVIEW_STATE } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { LibraryLikes, LIKE_FAILURE } from '../../src/bots-library/application/library-likes.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLikesStore } from '../../src/bots-library/infrastructure/prisma-likes-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { seedSnapshot } from '../support/snapshots.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-24T10:00:00Z')
const clock: Clock = { now: () => at }
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const CAT = '00000000-0000-4000-8000-00000000000c'
const PUBLIC = '00000000-0000-4000-8000-0000000000b1'
const PRIVATE = '00000000-0000-4000-8000-0000000000b2'

const bot = (id: string, userId: string): StoredBot => ({
  id,
  userId,
  name: 'News',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: at,
  updatedAt: at
})

describe('the likes of the bots library, in the database (task 25.5)', () => {
  let database: Database
  let drop: () => Promise<void>
  let likes: LibraryLikes

  beforeAll(async () => {
    const test = await createTestDatabase('bot_likes')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    likes = new LibraryLikes(new PrismaLikesStore(database), new PrismaLibraryCounts(database), clock)
  })

  beforeEach(async () => {
    await database.botLike.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, BOB, CAT]) await createUser(database, id, at)
    await database.user.updateMany({ data: { name: 'Name' } })
    const bots = new PrismaBotRepository(database)
    await bots.create(bot(PUBLIC, ANN), 10)
    await bots.create(bot(PRIVATE, ANN), 10)
    await database.botProfile.create({
      data: { botId: PUBLIC, published: true, publishedAt: at, createdAt: at, updatedAt: at }
    })
    await seedSnapshot(database, PUBLIC, { at })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const likesOf = (botId: string): Promise<number> => database.botLike.count({ where: { botId } })

  it('leaves one like when the same user presses twice at once', async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, () => likes.like(BOB, PUBLIC)))

    expect(answers.every((answer) => answer.ok)).toBe(true)
    expect(await likesOf(PUBLIC)).toBe(1)
    expect(await likes.like(BOB, PUBLIC)).toEqual({ ok: true, value: { liked: true, likes: 1 } })
  })

  it('counts each user once, takes a like back by the second press and leaves the others', async () => {
    await likes.like(BOB, PUBLIC)
    await likes.like(CAT, PUBLIC)

    expect(await likes.unlike(BOB, PUBLIC)).toEqual({ ok: true, value: { liked: false, likes: 1 } })
    expect(await likes.unlike(BOB, PUBLIC)).toEqual({ ok: true, value: { liked: false, likes: 1 } })
    expect(await likesOf(PUBLIC)).toBe(1)
  })

  it("makes no like of the owner's own bot", async () => {
    expect(await likes.like(ANN, PUBLIC)).toEqual({ ok: false, error: LIKE_FAILURE.OwnBot })
    expect(await likesOf(PUBLIC)).toBe(0)
  })

  it('does not find a bot that is not published, and tells nothing of one that does not exist', async () => {
    expect(await likes.like(BOB, PRIVATE)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    expect(await likes.like(BOB, randomUUID())).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    expect(await likes.unlike(BOB, PRIVATE)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    expect(await likesOf(PRIVATE)).toBe(0)
  })

  it('keeps the likes of a bot taken out of the library, and it is not found while it is out; they count again on its return', async () => {
    await likes.like(BOB, PUBLIC)
    await database.botProfile.update({ where: { botId: PUBLIC }, data: { published: false } })

    expect(await likes.like(CAT, PUBLIC)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    expect(await likes.unlike(BOB, PUBLIC)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
    expect(await likesOf(PUBLIC)).toBe(1)
    expect(await likes.mine(BOB, [PUBLIC])).toEqual({ ok: true, value: { liked: [], own: [] } })

    await database.botProfile.update({ where: { botId: PUBLIC }, data: { published: true } })
    expect(await likes.mine(BOB, [PUBLIC])).toEqual({ ok: true, value: { liked: [PUBLIC], own: [] } })
    expect(await likes.like(CAT, PUBLIC)).toEqual({ ok: true, value: { liked: true, likes: 2 } })
  })

  it('does not find a bot that waits for a review, one that an admin blocked, or one of a user who may not publish', async () => {
    for (const change of [{ review: BOT_REVIEW_STATE.Waiting }, { blockedAt: at, blockedReason: 'spam' }]) {
      await database.botProfile.update({ where: { botId: PUBLIC }, data: change })
      expect(await likes.like(BOB, PUBLIC)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
      await database.botProfile.update({
        where: { botId: PUBLIC },
        data: { review: BOT_REVIEW_STATE.None, blockedAt: null, blockedReason: null }
      })
    }
    await database.user.update({ where: { id: ANN }, data: { mayPublish: false } })
    expect(await likes.like(BOB, PUBLIC)).toEqual({ ok: false, error: LIKE_FAILURE.NotFound })
  })

  it('tells a user which bots they liked and which are their own, and no one else', async () => {
    await likes.like(BOB, PUBLIC)

    expect(await likes.mine(BOB, [PUBLIC, PRIVATE])).toEqual({ ok: true, value: { liked: [PUBLIC], own: [] } })
    expect(await likes.mine(CAT, [PUBLIC])).toEqual({ ok: true, value: { liked: [], own: [] } })
    expect(await likes.mine(ANN, [PUBLIC, PRIVATE])).toEqual({ ok: true, value: { liked: [], own: [PUBLIC] } })
  })

  it('asks the store of no bot and of a bot with no profile', async () => {
    const store = new PrismaLikesStore(database)

    expect(await store.among(BOB, [])).toEqual({ liked: [], own: [] })
    expect(await store.among(BOB, [randomUUID()])).toEqual({ liked: [], own: [] })
    expect(await store.ownerOfPublicBot(PUBLIC)).toBe(ANN)
  })

  it('loses the likes of an erased account, and the count with them', async () => {
    await likes.like(BOB, PUBLIC)
    await likes.like(CAT, PUBLIC)
    await database.user.delete({ where: { id: BOB } })

    expect(await likesOf(PUBLIC)).toBe(1)
    expect(await likes.like(CAT, PUBLIC)).toEqual({ ok: true, value: { liked: true, likes: 1 } })
  })
})
