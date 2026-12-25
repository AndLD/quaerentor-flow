import { randomUUID } from 'node:crypto'
import { BOT_REVIEW_STATE } from '@quaerentor/contracts'
import { SNAPSHOT_STATUS } from '../../src/bots-library/application/bots-library-store.js'
import { type ImageViewer, VISITOR } from '../../src/bots-library/application/picture-readers.js'
import { PrismaPictureStore } from '../../src/bots-library/infrastructure/prisma-picture-store.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { seedSnapshot } from '../support/snapshots.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date(Date.UTC(2026, 11, 20, 10))
const [ANN, BOB] = [randomUUID(), randomUUID()]
const PUBLIC_IMAGE = 'bot-images/11111111-1111-4111-8111-111111111111.jpg'
const PUBLIC_COVER = 'bot-images/22222222-2222-4222-8222-222222222222.jpg'
const NEW_IMAGE = 'bot-images/33333333-3333-4333-8333-333333333333.jpg'
const NEW_COVER = 'bot-images/44444444-4444-4444-8444-444444444444.jpg'
const UNPUBLISHED = 'bot-images/55555555-5555-4555-8555-555555555555.jpg'
const ANN_VIEWER: ImageViewer = { userId: ANN, reviewsLibrary: false }
const BOB_VIEWER: ImageViewer = { userId: BOB, reviewsLibrary: false }
const ADMIN: ImageViewer = { userId: BOB, reviewsLibrary: true }

describe('who may read a picture, over the store (I-194)', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository
  let store: PrismaPictureStore
  let botId: string

  /** A bot of Ann, published, with an image and a cover in its profile and in its public snapshot. */
  async function publish(): Promise<string> {
    const id = randomUUID()
    await bots.create(
      {
        id,
        userId: ANN,
        name: 'Pictured',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      100
    )
    await database.botProfile.create({
      data: {
        botId: id,
        published: true,
        publishedAt: at,
        anonymous: true,
        imageKey: PUBLIC_IMAGE,
        coverImageKey: PUBLIC_COVER,
        createdAt: at,
        updatedAt: at
      }
    })
    await seedSnapshot(database, id, { at })
    return id
  }

  beforeAll(async () => {
    const test = await createTestDatabase('picture_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    store = new PrismaPictureStore(database)
  })

  beforeEach(async () => {
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, BOB]) await createUser(database, id, at)
    botId = await publish()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('opens the image and the cover of a public bot to everyone, and no other file', async () => {
    expect(await store.isOpen(PUBLIC_IMAGE)).toBe(true)
    expect(await store.isOpen(PUBLIC_COVER)).toBe(true)
    expect(await store.isOpen(UNPUBLISHED)).toBe(false)
  })

  it('closes them when the bot is not public, whatever the reason, and opens them when it is again', async () => {
    const reasons: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      [
        'taken out',
        () => database.botProfile.update({ where: { botId }, data: { published: false } }),
        () => database.botProfile.update({ where: { botId }, data: { published: true } })
      ],
      [
        'blocked',
        () => database.botProfile.update({ where: { botId }, data: { blockedAt: at } }),
        () => database.botProfile.update({ where: { botId }, data: { blockedAt: null } })
      ],
      [
        'waiting for a review',
        () => database.botProfile.update({ where: { botId }, data: { review: BOT_REVIEW_STATE.Waiting } }),
        () => database.botProfile.update({ where: { botId }, data: { review: BOT_REVIEW_STATE.None } })
      ],
      [
        'deleted',
        () => database.bot.update({ where: { id: botId }, data: { deletedAt: at } }),
        () => database.bot.update({ where: { id: botId }, data: { deletedAt: null } })
      ],
      [
        'of an author who may not publish',
        () => database.user.update({ where: { id: ANN }, data: { mayPublish: false } }),
        () => database.user.update({ where: { id: ANN }, data: { mayPublish: true } })
      ]
    ]

    for (const [reason, close, open] of reasons) {
      await close()
      expect([reason, await store.isOpen(PUBLIC_IMAGE)]).toEqual([reason, false])
      await open()
      expect([reason, await store.isOpen(PUBLIC_IMAGE)]).toEqual([reason, true])
    }
  })

  it('does not open a picture that only the profile holds, or one that only an update that waits holds', async () => {
    await database.botProfile.update({ where: { botId }, data: { imageKey: NEW_IMAGE } })
    expect(await store.isOpen(NEW_IMAGE)).toBe(false)

    await database.botProfile.update({ where: { botId }, data: { coverImageKey: NEW_COVER } })
    await seedSnapshot(database, botId, { status: SNAPSHOT_STATUS.Waiting })

    expect(await store.isOpen(NEW_IMAGE)).toBe(false)
    expect(await store.isOpen(NEW_COVER)).toBe(false)
    // The public snapshot is still the one that shows the first pictures
    expect(await store.isOpen(PUBLIC_IMAGE)).toBe(true)
  })

  it('lets the owner read what their profile or their snapshots hold, though the bot is not public, and nobody else', async () => {
    await database.botProfile.update({ where: { botId }, data: { published: false, imageKey: NEW_IMAGE } })

    expect(await store.isReadBy(NEW_IMAGE, ANN_VIEWER)).toBe(true)
    expect(await store.isReadBy(PUBLIC_COVER, ANN_VIEWER)).toBe(true)
    expect(await store.isReadBy(UNPUBLISHED, ANN_VIEWER)).toBe(false)
    expect(await store.isReadBy(NEW_IMAGE, BOB_VIEWER)).toBe(false)
    expect(await store.isReadBy(NEW_IMAGE, VISITOR)).toBe(false)
  })

  it('lets an admin who sees the library read what a public snapshot or the one that waits holds, and not what only a profile holds', async () => {
    await database.botProfile.update({ where: { botId }, data: { published: false, coverImageKey: NEW_COVER } })
    expect(await store.isReadBy(PUBLIC_IMAGE, ADMIN)).toBe(true)
    expect(await store.isReadBy(NEW_COVER, ADMIN)).toBe(false)

    await seedSnapshot(database, botId, { status: SNAPSHOT_STATUS.Waiting })

    expect(await store.isReadBy(NEW_COVER, ADMIN)).toBe(true)
    expect(await store.isReadBy(NEW_COVER, BOB_VIEWER)).toBe(false)
  })

  it('reads nothing of a bot that was deleted', async () => {
    await database.bot.update({ where: { id: botId }, data: { deletedAt: at } })

    expect(await store.isReadBy(PUBLIC_IMAGE, ANN_VIEWER)).toBe(false)
    expect(await store.isReadBy(PUBLIC_IMAGE, ADMIN)).toBe(false)
  })
})
