import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaManagerStore } from '../../src/bot-invitations/infrastructure/prisma-manager-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-28T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const MAX = '00000000-0000-4000-8000-0000000000ba'
const EDDIE = '00000000-0000-4000-8000-00000000000e'
const BOT = '00000000-0000-4000-8000-0000000000b1'

describe('who manages a bot and who gave what to it, in the database (task I-233)', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaManagerStore

  beforeAll(async () => {
    const test = await createTestDatabase('manager_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaManagerStore(database)
  })

  beforeEach(async () => {
    await database.botGift.deleteMany()
    await database.botSecret.deleteMany()
    await database.botApiKey.deleteMany()
    await database.requestSecret.deleteMany()
    await database.botGuest.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, MAX, EDDIE]) await createUser(database, id, at)
    await database.user.update({ where: { id: MAX }, data: { name: 'Max', email: 'max@example.com' } })
    await new PrismaBotRepository(database).create(
      {
        id: BOT,
        userId: ANN,
        name: 'News',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      10
    )
    for (const [userId, access] of [
      [MAX, 'manager'],
      [EDDIE, 'editor']
    ] as const) {
      await database.botGuest.create({
        data: { botId: BOT, userId, access, grantedBy: ANN, createdAt: at, updatedAt: at }
      })
    }
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('knows a manager of a bot that is there, and nobody else: an editor, the owner, a stranger', async () => {
    expect(await store.managerOf(BOT, MAX)).toEqual({
      ownerId: ANN,
      botName: 'News',
      name: 'Max',
      email: 'max@example.com'
    })
    for (const userId of [EDDIE, ANN, 'nobody']) {
      expect(
        await store.managerOf(BOT, userId.length === 36 ? userId : '00000000-0000-4000-8000-000000000999')
      ).toBeNull()
    }
  })

  it('shuts a manager as the guard does: a resting access, a blocked manager, a blocked owner, one that is being deleted, a bot that is deleted', async () => {
    await database.botGuest.update({ where: { botId_userId: { botId: BOT, userId: MAX } }, data: { restsSince: at } })
    expect(await store.managerOf(BOT, MAX)).toBeNull()
    await database.botGuest.update({ where: { botId_userId: { botId: BOT, userId: MAX } }, data: { restsSince: null } })

    await database.user.update({ where: { id: MAX }, data: { access: 'blocked' } })
    expect(await store.managerOf(BOT, MAX)).toBeNull()
    await database.user.update({ where: { id: MAX }, data: { access: 'active' } })

    await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
    expect(await store.managerOf(BOT, MAX)).toBeNull()
    await database.user.update({ where: { id: ANN }, data: { access: 'active' } })

    await database.accountDeletion.create({ data: { userId: ANN, requestedAt: at, eraseAt: at } })
    expect(await store.managerOf(BOT, MAX)).toBeNull()
    await database.accountDeletion.deleteMany()

    await database.bot.update({ where: { id: BOT }, data: { deletedAt: at } })
    expect(await store.managerOf(BOT, MAX)).toBeNull()
  })

  it('keeps who gave a secret in place of the earlier note, drops it when the owner gives it or it is taken, and lists only the notes of secrets that are still there', async () => {
    await store.keepGift(BOT, 'channel_token', 'main', MAX, at)
    await store.keepGift(BOT, 'channel_token', 'main', EDDIE, at)
    await store.keepGift(BOT, 'api_key', 'gemini', MAX, at)
    await store.keepGift(BOT, 'request_secret', 'API_KEY', MAX, at)
    await store.keepGift(BOT, 'api_key', 'tavily', MAX, at)
    // The channel's token, the key and the secret are there; the key of Tavily was taken away without the note
    await database.botSecret.create({
      data: { botId: BOT, destinationId: 'main', record: 'r', hint: 'wxyz', keyId: 'k', createdAt: at, updatedAt: at }
    })
    await database.botApiKey.create({
      data: { botId: BOT, provider: 'gemini', record: 'r', hint: 'wxyz', keyId: 'k', createdAt: at, updatedAt: at }
    })
    await database.requestSecret.create({
      data: { botId: BOT, name: 'API_KEY', record: 'r', hint: 'wxyz', keyId: 'k', createdAt: at, updatedAt: at }
    })

    const listed = await store.giftsOf(BOT)

    expect(listed.map(({ kind, ref, givenBy }) => `${kind}/${ref}/${givenBy ?? ''}`).sort()).toEqual([
      `api_key/gemini/${MAX}`,
      `channel_token/main/${EDDIE}`,
      `request_secret/API_KEY/${MAX}`
    ])
    expect(listed.find(({ ref }) => ref === 'gemini')).toMatchObject({ name: 'Max', email: 'max@example.com' })

    await store.keepGift(BOT, 'api_key', 'gemini', null, at)
    await store.dropGift(BOT, 'channel_token', 'main')
    expect((await store.giftsOf(BOT)).map(({ kind }) => kind)).toEqual(['request_secret'])
    // A guest whose account is erased leaves the note, with no giver
    await database.user.delete({ where: { id: MAX } })
    expect(await store.giftsOf(BOT)).toMatchObject([{ kind: 'request_secret', givenBy: null, name: null, email: null }])
  })
})
