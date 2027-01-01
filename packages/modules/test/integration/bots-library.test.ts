import { randomUUID } from 'node:crypto'
import { BOT_REVIEW_STATE, COVER_COLOR, type BotReviewState, PUBLISH_BLOCK } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { USER_ACCESS } from '../../src/accounts/index.js'
import { BotImages } from '../../src/bot-images/application/bot-images.js'
import { PrismaBotImageStore } from '../../src/bot-images/infrastructure/prisma-bot-image-store.js'
import { BotsLibrary, PROFILE_FAILURE } from '../../src/bots-library/application/bots-library.js'
import { isPublic } from '../../src/bots-library/application/public-rule.js'
import { PrismaBotsLibraryStore } from '../../src/bots-library/infrastructure/prisma-bots-library-store.js'
import { PrismaLibraryCounts } from '../../src/bots-library/infrastructure/prisma-library-counts.js'
import { PrismaLibraryRuns } from '../../src/bots-library/infrastructure/prisma-library-runs.js'
import { publicBotWhere } from '../../src/bots-library/infrastructure/public-bot-where.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { PrismaErasureStore } from '../../src/account-data/infrastructure/prisma-erasure-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../support/review.js'
import { fakeSources } from '../support/sources-view.js'

const at = new Date('2026-12-24T10:00:00Z')
const clock: Clock = { now: () => at }
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const CAT = '00000000-0000-4000-8000-00000000000c'
const bot = (id: string, userId: string, configuration = ownerConfiguration): StoredBot => ({
  id,
  userId,
  name: 'News',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration,
  tokens: [],
  createdAt: at,
  updatedAt: at
})

describe('the store of the bots library (task 25.1)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaBotsLibraryStore
  let bots: PrismaBotRepository
  let library: BotsLibrary
  let runs: PrismaLibraryRuns
  const files = new MemoryFiles()
  let images: BotImages

  beforeAll(async () => {
    const test = await createTestDatabase('bots_library')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaBotsLibraryStore(database)
    images = new BotImages(files, new PrismaBotImageStore(database), clock, { warn: () => undefined })
    bots = new PrismaBotRepository(database)
    runs = new PrismaLibraryRuns(database)
    library = new BotsLibrary(
      store,
      new PrismaLibraryCounts(database),
      fakeSources(),
      clock,
      images,
      runs,
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )
  })

  beforeEach(async () => {
    await database.botLike.deleteMany()
    await database.botCopy.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
    await createUser(database, CAT, at)
    await database.user.update({
      where: { id: ANN },
      data: { name: 'Ann', email: 'ann@example.test', avatarKey: 'avatars/ann.jpg' }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('the rule of when a bot is public, as the filter of the store', () => {
    interface Case {
      readonly published: boolean
      readonly deleted: boolean
      readonly blocked: boolean
      readonly review: BotReviewState
      readonly anonymous: boolean
      readonly access: string
      readonly deleting: boolean
      readonly mayPublish: boolean
      readonly named: boolean
      /** The bot has a snapshot that everyone reads (I-199). */
      readonly snapshot: boolean
    }

    function* everyCase(): Generator<Case> {
      for (const published of [true, false])
        for (const deleted of [false, true])
          for (const blocked of [false, true])
            for (const review of Object.values(BOT_REVIEW_STATE))
              for (const anonymous of [false, true])
                for (const access of Object.values(USER_ACCESS))
                  for (const deleting of [false, true])
                    for (const mayPublish of [true, false])
                      for (const named of [true, false])
                        for (const snapshot of [true, false])
                          yield {
                            published,
                            deleted,
                            blocked,
                            review,
                            anonymous,
                            access,
                            deleting,
                            mayPublish,
                            named,
                            snapshot
                          }
    }

    it('selects exactly the bots that isPublic says are public, in every combination of the facts', async () => {
      const cases = [...everyCase()]
      const owners = new Map<string, string>()
      for (const { access, deleting, mayPublish, named } of cases) {
        const key = `${access}/${String(deleting)}/${String(mayPublish)}/${String(named)}`
        if (owners.has(key)) continue
        const id = randomUUID()
        owners.set(key, id)
        await database.user.create({
          data: {
            id,
            language: 'uk',
            timeZone: 'Europe/Kyiv',
            createdAt: at,
            access,
            mayPublish,
            name: named ? 'Name' : null
          }
        })
        if (deleting) await database.accountDeletion.create({ data: { userId: id, requestedAt: at, eraseAt: at } })
      }
      const rows = cases.map((facts) => ({
        facts,
        id: randomUUID(),
        userId:
          owners.get(`${facts.access}/${String(facts.deleting)}/${String(facts.mayPublish)}/${String(facts.named)}`) ??
          ''
      }))
      await database.bot.createMany({
        data: rows.map(({ id, userId, facts }) => ({
          id,
          userId,
          name: 'Bot',
          state: 'active',
          version: 1,
          createdAt: at,
          updatedAt: at,
          deletedAt: facts.deleted ? at : null
        }))
      })
      await database.botProfile.createMany({
        data: rows.map(({ id, facts }) => ({
          botId: id,
          published: facts.published,
          publishedAt: at,
          anonymous: facts.anonymous,
          blockedAt: facts.blocked ? at : null,
          review: facts.review,
          createdAt: at,
          updatedAt: at
        }))
      })
      await database.botSnapshot.createMany({
        data: rows
          .filter(({ facts }) => facts.snapshot)
          .map(({ id }) => ({
            id: randomUUID(),
            botId: id,
            status: 'public',
            number: 1,
            madeAt: at,
            botVersion: 1,
            fingerprint: 'fingerprint'
          }))
      })

      const selected = new Set(
        (await database.botProfile.findMany({ where: publicBotWhere, select: { botId: true } })).map(
          ({ botId }) => botId
        )
      )
      const expected = rows.filter(({ facts }) =>
        isPublic({
          published: facts.published,
          deleted: facts.deleted,
          blocked: facts.blocked,
          review: facts.review,
          anonymous: facts.anonymous,
          snapshot: facts.snapshot,
          owner: {
            active: facts.access === USER_ACCESS.Active,
            deleting: facts.deleting,
            mayPublish: facts.mayPublish,
            named: facts.named
          }
        })
      )

      expect(cases).toHaveLength(3072)
      expect(expected.length).toBeGreaterThan(0)
      expect(expected.length).toBeLessThan(cases.length)
      expect(selected).toEqual(new Set(expected.map(({ id }) => id)))
    }, 120_000)
  })

  describe('the profile of a bot', () => {
    const BOT = '00000000-0000-4000-8000-0000000000b1'

    beforeEach(async () => {
      await bots.create(bot(BOT, ANN), 10)
    })

    it('is not published, with no picture and nothing set by the admins, until its owner makes one', async () => {
      const found = await library.profileOf(ANN, BOT)

      expect(found).toMatchObject({
        ok: true,
        value: {
          botId: BOT,
          published: false,
          public: false,
          anonymous: false,
          description: '',
          review: BOT_REVIEW_STATE.None,
          blocked: false,
          mayPublish: true,
          blockedBy: null,
          authorName: 'Ann'
        }
      })
      expect(await database.botProfile.count()).toBe(0)
    })

    it('is the bot of its owner alone, and never one that was deleted', async () => {
      expect(await library.profileOf(BOB, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
      expect(await library.update(BOB, BOT, { published: true })).toEqual({
        ok: false,
        error: PROFILE_FAILURE.NotFound
      })
      await bots.delete(ANN, BOT, at)
      expect(await library.profileOf(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.NotFound })
      expect(await library.publicBot(BOT)).toBeNull()
    })

    it('is published by its owner, and then everyone reads the bot with its author, its tags and the day', async () => {
      await bots.saveVersion(ANN, BOT, {
        version: 1,
        configuration: { ...ownerConfiguration, tags: ['News', 'Ukraine'] },
        at
      })
      const published = await library.update(ANN, BOT, {
        published: true,
        description: 'Daily news',
        coverColor: COVER_COLOR.Blue
      })

      expect(published).toMatchObject({
        ok: true,
        value: { published: true, public: true, publishedAt: at.toISOString() }
      })
      const view = await library.publicBot(BOT)
      expect(view).toMatchObject({
        id: BOT,
        name: 'News',
        tags: ['News', 'Ukraine'],
        description: 'Daily news',
        coverColor: COVER_COLOR.Blue,
        publishedAt: '2026-12-24T00:00:00.000Z',
        author: { name: 'Ann', avatar: '/api/files/avatars/ann.jpg' },
        likes: 0,
        promoted: false
      })
      // No channel of the bot is public unless its owner chose it (I-243): the list is there, empty
      expect(view?.channels).toEqual([])
      expect(JSON.stringify(view)).not.toMatch(/ann@example|"channel"|owner_channel|"userId"/)
    })

    it('is taken out by its owner at once, and is not seen while it is out', async () => {
      await library.update(ANN, BOT, { published: true })
      await library.update(ANN, BOT, { published: false })

      expect(await library.publicBot(BOT)).toBeNull()
    })

    it('names no one of a bot that is anonymous, nowhere in the answer', async () => {
      await library.update(ANN, BOT, { published: true, anonymous: true })
      const view = await library.publicBot(BOT)

      expect(view).toMatchObject({ id: BOT, author: null })
      expect(JSON.stringify(view)).not.toMatch(/Ann|ann@|avatar|00000000-0000-4000-8000-00000000000a/)
    })

    it('is refused a switch on for a user with no name, unless the bot is anonymous: an email never takes the place of a name', async () => {
      await database.user.update({ where: { id: ANN }, data: { name: null } })

      expect(await library.update(ANN, BOT, { published: true })).toEqual({
        ok: false,
        error: PROFILE_FAILURE.AuthorUnnamed
      })
      expect(await library.update(ANN, BOT, { published: true, anonymous: true })).toMatchObject({
        ok: true,
        value: { public: true }
      })
      expect(await library.update(ANN, BOT, { anonymous: false })).toEqual({
        ok: false,
        error: PROFILE_FAILURE.AuthorUnnamed
      })
    })

    it('is hidden when the name is taken away later, and shown again with the name', async () => {
      await library.update(ANN, BOT, { published: true })
      await database.user.update({ where: { id: ANN }, data: { name: null } })
      expect(await library.publicBot(BOT)).toBeNull()
      await database.user.update({ where: { id: ANN }, data: { name: 'Ann' } })
      expect(await library.publicBot(BOT)).not.toBeNull()
    })

    it('is refused a switch on while an admin blocked the bot or took the right, with the reason, and edited all the same', async () => {
      await library.update(ANN, BOT, { description: 'Mine' })
      await database.botProfile.update({ where: { botId: BOT }, data: { blockedAt: at, blockedReason: 'Spam' } })

      expect(await library.update(ANN, BOT, { published: true })).toEqual({
        ok: false,
        error: { refused: PUBLISH_BLOCK.BotBlocked, reason: 'Spam' }
      })
      expect(await library.update(ANN, BOT, { description: 'Still mine' })).toMatchObject({
        ok: true,
        value: { description: 'Still mine', blocked: true, blockedReason: 'Spam', blockedBy: PUBLISH_BLOCK.BotBlocked }
      })

      await database.botProfile.update({ where: { botId: BOT }, data: { blockedAt: null, blockedReason: null } })
      await database.user.update({ where: { id: ANN }, data: { mayPublish: false, publishDeniedReason: 'Abuse' } })
      expect(await library.update(ANN, BOT, { published: true })).toEqual({
        ok: false,
        error: { refused: PUBLISH_BLOCK.UserMayNotPublish, reason: 'Abuse' }
      })
    })

    it('hides every bot of a user whose right was taken away, and shows it again when it is given back, with no change of the bot', async () => {
      await library.update(ANN, BOT, { published: true })
      await database.user.update({ where: { id: ANN }, data: { mayPublish: false } })
      expect(await library.publicBot(BOT)).toBeNull()
      await database.user.update({ where: { id: ANN }, data: { mayPublish: true } })
      expect(await library.publicBot(BOT)).not.toBeNull()
    })

    it.each([BOT_REVIEW_STATE.Waiting, BOT_REVIEW_STATE.Rejected])(
      'is not seen while its review says %s, though its user published it',
      async (review) => {
        await library.update(ANN, BOT, { published: true })
        await database.botProfile.update({ where: { botId: BOT }, data: { review } })

        expect(await library.publicBot(BOT)).toBeNull()
        expect(await library.profileOf(ANN, BOT)).toMatchObject({
          ok: true,
          value: { published: true, public: false, review }
        })
      }
    )

    it('is not seen when its owner asked to delete the account', async () => {
      await library.update(ANN, BOT, { published: true })
      await database.accountDeletion.create({ data: { userId: ANN, requestedAt: at, eraseAt: at } })

      expect(await library.publicBot(BOT)).toBeNull()
    })

    it('keeps the day of the first publishing across edits, and sets it again when the bot is switched on again', async () => {
      const later = new Date('2026-12-25T10:00:00Z')
      await library.update(ANN, BOT, { published: true })
      await library.update(ANN, BOT, { description: 'x' })
      expect(await database.botProfile.findUnique({ where: { botId: BOT } })).toMatchObject({ publishedAt: at })
      await library.update(ANN, BOT, { published: false })
      await new BotsLibrary(
        store,
        new PrismaLibraryCounts(database),
        fakeSources(),
        { now: () => later },
        images,
        runs,
        NEVER_REVIEWED,
        new RecordingAdminNotices()
      ).update(ANN, BOT, { published: true })
      expect(await database.botProfile.findUnique({ where: { botId: BOT } })).toMatchObject({ publishedAt: later })
    })

    it('is not published when the stored settings of the bot cannot be read by this version, and the snapshot of one that was is still read', async () => {
      const unreadable = { configuration: { nothing: 'known' } }
      await database.botVersion.update({ where: { botId_version: { botId: BOT, version: 1 } }, data: unreadable })

      expect(await library.update(ANN, BOT, { published: true })).toEqual({
        ok: false,
        error: PROFILE_FAILURE.Unreadable
      })
      expect(await database.botProfile.count({ where: { published: true } })).toBe(0)

      // A bot that was published keeps its snapshot, which is what is read; only an update of it needs the settings
      await database.botVersion.update({
        where: { botId_version: { botId: BOT, version: 1 } },
        data: { configuration: ownerConfiguration }
      })
      await library.update(ANN, BOT, { published: true })
      await database.botVersion.update({ where: { botId_version: { botId: BOT, version: 1 } }, data: unreadable })

      expect(await library.publicBot(BOT)).not.toBeNull()
      expect(await library.updateSnapshot(ANN, BOT)).toEqual({ ok: false, error: PROFILE_FAILURE.Unreadable })
    })

    it('shows no channel from a snapshot that this version cannot read, to everyone and to an admin who looks it over (I-243)', async () => {
      await library.update(ANN, BOT, { published: true, channels: [{ destinationId: 'main' }] })
      expect((await store.publicBot(BOT))?.channelIds).toHaveLength(1)

      await database.botSnapshot.updateMany({ where: { botId: BOT }, data: { settings: { nothing: 'known' } } })

      expect((await store.publicBot(BOT))?.channelIds).toEqual([])
      expect((await store.reviewBot(BOT))?.bot.channelIds).toEqual([])
    })

    it('is for a bot by its id, and a text that is not an id finds none', async () => {
      expect(await library.publicBot('not-an-id')).toBeNull()
    })
  })

  describe('the counts of the likes and the copies', () => {
    const SOURCE = '00000000-0000-4000-8000-0000000000c1'
    const OTHER = '00000000-0000-4000-8000-0000000000c2'
    const counts = (): PrismaLibraryCounts => new PrismaLibraryCounts(database)

    beforeEach(async () => {
      await bots.create(bot(SOURCE, ANN), 10)
      await bots.create(bot(OTHER, ANN), 10)
    })

    it('are all zero until a like or a copy is written, for a bot that is not known too', async () => {
      const unknown = '00000000-0000-4000-8000-0000000000ff'

      expect(await counts().of([SOURCE, unknown])).toEqual(
        new Map([
          [SOURCE, { likes: 0, copies: 0, copiers: 0, presses: 0 }],
          [unknown, { likes: 0, copies: 0, copiers: 0, presses: 0 }]
        ])
      )
      expect((await counts().of([])).size).toBe(0)
    })

    it('count the likes, the copies and the people who copied, once for a person however many copies', async () => {
      await database.botLike.createMany({
        data: [BOB, CAT].map((userId) => ({ botId: SOURCE, userId, createdAt: at }))
      })
      const copies = [BOB, BOB, CAT]
      for (const userId of copies) {
        const copyBotId = randomUUID()
        await bots.create(bot(copyBotId, userId), 10)
        await database.botCopy.create({ data: { copyBotId, sourceBotId: SOURCE, userId, createdAt: at } })
      }

      expect((await counts().of([SOURCE, OTHER])).get(SOURCE)).toEqual({ likes: 2, copies: 3, copiers: 2, presses: 0 })
      expect((await counts().of([SOURCE, OTHER])).get(OTHER)).toEqual({ likes: 0, copies: 0, copiers: 0, presses: 0 })
    })

    it("count the owner's own like and own copy of their bot in none", async () => {
      const copyBotId = randomUUID()
      await bots.create(bot(copyBotId, ANN), 10)
      await database.botLike.create({ data: { botId: SOURCE, userId: ANN, createdAt: at } })
      await database.botCopy.create({ data: { copyBotId, sourceBotId: SOURCE, userId: ANN, createdAt: at } })

      expect((await counts().of([SOURCE])).get(SOURCE)).toEqual({ likes: 0, copies: 0, copiers: 0, presses: 0 })
    })

    it('do not break when a user is erased, nor when a bot is deleted or erased', async () => {
      const copyBotId = randomUUID()
      await bots.create(bot(copyBotId, BOB), 10)
      await database.botLike.create({ data: { botId: SOURCE, userId: BOB, createdAt: at } })
      await database.botCopy.create({ data: { copyBotId, sourceBotId: SOURCE, userId: BOB, createdAt: at } })
      await database.botLike.create({ data: { botId: SOURCE, userId: CAT, createdAt: at } })

      // The copier's bots go before the copier (the owner of a bot is never deleted while it has one)
      await database.bot.delete({ where: { id: copyBotId } })
      await database.user.delete({ where: { id: BOB } })
      expect((await counts().of([SOURCE])).get(SOURCE)).toEqual({ likes: 1, copies: 0, copiers: 0, presses: 0 })

      await bots.delete(ANN, SOURCE, at)
      expect((await counts().of([SOURCE])).get(SOURCE)).toEqual({ likes: 0, copies: 0, copiers: 0, presses: 0 })
      await database.botVersion.deleteMany({ where: { botId: SOURCE } })
      await database.bot.delete({ where: { id: SOURCE } })
      expect(await database.botLike.count({ where: { botId: SOURCE } })).toBe(0)
      expect((await counts().of([SOURCE])).get(SOURCE)).toEqual({ likes: 0, copies: 0, copiers: 0, presses: 0 })
    })

    it('are kept for the copy when its source is erased: the copy stays, and names no source', async () => {
      const copyBotId = randomUUID()
      await bots.create(bot(copyBotId, BOB), 10)
      await database.botCopy.create({ data: { copyBotId, sourceBotId: SOURCE, userId: BOB, createdAt: at } })
      await database.botVersion.deleteMany({ where: { botId: SOURCE } })
      await database.bot.delete({ where: { id: SOURCE } })

      expect(await database.botCopy.findUnique({ where: { copyBotId } })).toMatchObject({ sourceBotId: null })
      expect(await database.bot.count({ where: { id: copyBotId } })).toBe(1)
    })
  })

  describe('the tags of a bot', () => {
    const BOT = '00000000-0000-4000-8000-0000000000d1'

    it('are kept in lower case, each once, with every save of the bot, for the library to find it by', async () => {
      await bots.create(bot(BOT, ANN, { ...ownerConfiguration, tags: ['News', 'Київ'] }), 10)
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).tagKeys).toEqual(['news', 'київ'])

      await bots.saveVersion(ANN, BOT, { version: 1, configuration: { ...ownerConfiguration, tags: ['Sport'] }, at })
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).tagKeys).toEqual(['sport'])
      expect(await database.bot.count({ where: { tagKeys: { has: 'sport' } } })).toBe(1)

      await bots.saveVersion(ANN, BOT, { version: 2, configuration: ownerConfiguration, at })
      expect((await database.bot.findUniqueOrThrow({ where: { id: BOT } })).tagKeys).toEqual([])
    })

    it('are none for a bot that was stored before them, which is still read', async () => {
      await bots.create(bot(BOT, ANN), 10)
      const stored = (await database.botVersion.findFirstOrThrow({ where: { botId: BOT } })).configuration as Record<
        string,
        unknown
      >
      const without = Object.fromEntries(Object.entries(stored).filter(([key]) => key !== 'tags'))
      await database.botVersion.updateMany({ where: { botId: BOT }, data: { configuration: without as never } })

      expect((await bots.find(ANN, BOT))?.configuration.tags).toEqual([])
    })
  })
  describe('the pictures, the preview and the suggestions of the tags (task 25.2)', () => {
    const BOT = '00000000-0000-4000-8000-0000000000e1'
    const BOBS = '00000000-0000-4000-8000-0000000000e2'
    const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')

    beforeEach(async () => {
      await database.user.update({ where: { id: BOB }, data: { name: 'Bob' } })
      await bots.create(bot(BOT, ANN, { ...ownerConfiguration, tags: ['News', 'Sport'] }), 10)
      await bots.create(bot(BOBS, BOB, { ...ownerConfiguration, tags: ['news', 'Київ'] }), 10)
      files.files.clear()
    })

    it('keeps the key of a picture in the profile, made with it, replaces the file, and a cover colour takes the cover image away', async () => {
      expect(await images.set(ANN, BOT, 'image', JPEG)).toBe(true)
      await images.set(ANN, BOT, 'cover', JPEG)
      const first = await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })
      expect(first.imageKey).toMatch(/^bot-images\/[0-9a-f-]{36}\.jpg$/)
      const [imageKey, coverKey] = [first.imageKey ?? '', first.coverImageKey ?? '']
      expect(await library.profileOf(ANN, BOT)).toMatchObject({
        ok: true,
        value: {
          image: `/api/files/${imageKey}`,
          coverImage: `/api/files/${coverKey}`,
          coverColor: null
        }
      })

      await images.set(ANN, BOT, 'image', JPEG)
      expect(files.files.size).toBe(2)
      expect(files.files.has(first.imageKey ?? '')).toBe(false)

      await library.update(ANN, BOT, { coverColor: 'teal' })
      expect(await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })).toMatchObject({
        coverImageKey: null,
        coverColor: 'teal'
      })
      expect(files.files.size).toBe(1)
    })

    it('finds no bot of another user for a picture, and deletes the files of a bot that was deleted', async () => {
      expect(await images.set(BOB, BOT, 'image', JPEG)).toBe(false)
      await images.set(ANN, BOT, 'image', JPEG)
      await images.set(ANN, BOT, 'cover', JPEG)

      await bots.delete(ANN, BOT, at)
      expect(await images.set(ANN, BOT, 'image', JPEG)).toBe(false)
      await images.discardOf(BOT)

      expect(files.files.size).toBe(0)
      expect(await database.botProfile.findUniqueOrThrow({ where: { botId: BOT } })).toMatchObject({
        imageKey: null,
        coverImageKey: null
      })
    })

    it('previews a bot of the user before it is published, by the same view, and a bot of another user not at all', async () => {
      await library.update(ANN, BOT, { description: 'Mine' })
      await images.set(ANN, BOT, 'image', JPEG)

      const preview = await library.previewOf(ANN, BOT)
      expect(preview).toMatchObject({
        id: BOT,
        description: 'Mine',
        tags: ['News', 'Sport'],
        author: { name: 'Ann' },
        publishedAt: '2026-12-24T00:00:00.000Z'
      })
      expect(preview?.image).toMatch(/^\/api\/files\/bot-images\//)
      expect(await library.publicBot(BOT)).toBeNull()
      expect(await library.previewOf(BOB, BOT)).toBeNull()

      await library.update(ANN, BOT, { anonymous: true })
      expect(await library.previewOf(ANN, BOT)).toMatchObject({ author: null })
      await bots.delete(ANN, BOT, at)
      expect(await library.previewOf(ANN, BOT)).toBeNull()
    })

    it('suggests the tags of the public bots of other users only, never those of a bot that is hidden, blocked or the asker’s own', async () => {
      await library.update(BOB, BOBS, { published: true })
      await library.update(ANN, BOT, { published: true })
      expect(await library.tagSuggestions(ANN)).toEqual({ tags: ['news', 'київ'] })
      expect(await library.tagSuggestions(BOB)).toEqual({ tags: ['news', 'sport'] })

      await database.botProfile.update({ where: { botId: BOBS }, data: { blockedAt: at } })
      expect(await library.tagSuggestions(ANN)).toEqual({ tags: [] })
      await database.botProfile.update({ where: { botId: BOBS }, data: { blockedAt: null, published: false } })
      expect(await library.tagSuggestions(ANN)).toEqual({ tags: [] })
    })

    it('lists the keys of the pictures of every bot of a user, the deleted ones too, for the erasure of the account', async () => {
      await images.set(ANN, BOT, 'image', JPEG)
      await images.set(ANN, BOT, 'cover', JPEG)
      await bots.delete(ANN, BOT, at)

      const keys = await new PrismaErasureStore(database).botImageKeysOf(ANN)

      expect(keys).toHaveLength(2)
      expect(await new PrismaErasureStore(database).botImageKeysOf(BOB)).toEqual([])
    })
  })
})
