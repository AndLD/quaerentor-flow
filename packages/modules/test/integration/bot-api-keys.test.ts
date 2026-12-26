import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaBotKeyRepository } from '../../src/accounts/infrastructure/prisma-bot-key-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER = '00000000-0000-4000-8000-0000000000b2'
const at = new Date('2026-12-31T10:00:00Z')

const key = (
  botId: string,
  provider = 'gemini',
  record = 'record-1'
): Parameters<PrismaBotKeyRepository['save']>[1] => ({
  botId,
  provider,
  record,
  hint: '…abcd',
  keyId: 'first',
  state: 'valid',
  at
})

describe("a bot's own keys in the store (I-188)", () => {
  let database: Database
  let drop: () => Promise<void>
  let keys: PrismaBotKeyRepository
  let bots: PrismaBotRepository

  const makeBot = (id: string, userId: string, name: string): Promise<unknown> =>
    bots.create(
      {
        id,
        userId,
        name,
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

  beforeAll(async () => {
    const test = await createTestDatabase('bot_api_keys')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    keys = new PrismaBotKeyRepository(database)
    bots = new PrismaBotRepository(database)
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.botApiKey.deleteMany()
    await database.bot.deleteMany()
    await makeBot(BOT, ANN, 'News')
    await makeBot(OTHER, ANN, 'Other')
  })

  it('keeps a key for the bot of its user alone, replaces it, and opens it with the name of the bot', async () => {
    expect(await keys.save(BOB, key(BOT))).toBe(false)
    expect(await keys.save(ANN, key(BOT))).toBe(true)
    expect(await keys.save(ANN, key(BOT, 'gemini', 'record-2'))).toBe(true)

    expect(await keys.recordOf(BOT, 'gemini')).toEqual({ record: 'record-2', botName: 'News' })
    expect(await keys.recordOf(BOT, 'tavily')).toBeNull()
    expect(await keys.recordOf(OTHER, 'gemini')).toBeNull()
    expect(await keys.nameOfOwnBot(ANN, BOT)).toBe('News')
    expect(await keys.nameOfOwnBot(BOB, BOT)).toBeNull()
    expect(await keys.nameOfOwnBot(ANN, 'not-an-id')).toBeNull()
  })

  it('keeps nothing for a bot that was deleted, and erases what a deleted bot had', async () => {
    await keys.save(ANN, key(BOT))
    await keys.save(ANN, key(OTHER, 'tavily'))

    expect(await bots.delete(ANN, BOT, at)).toBe(true)

    expect(await database.botApiKey.count({ where: { botId: BOT } })).toBe(0)
    expect(await database.botApiKey.count({ where: { botId: OTHER } })).toBe(1)
    expect(await keys.save(ANN, key(BOT))).toBe(false)
    expect(await database.botApiKey.count({ where: { botId: BOT } })).toBe(0)
    expect(await keys.nameOfOwnBot(ANN, BOT)).toBeNull()
  })

  it('lists the keys of a bot and the bots of a user that have one, not the deleted ones', async () => {
    await keys.save(ANN, key(BOT, 'tavily'))
    await keys.save(ANN, key(BOT, 'gemini'))
    await keys.save(ANN, key(OTHER, 'gemini'))
    await bots.delete(ANN, OTHER, at)

    expect((await keys.list(BOT)).map(({ provider }) => provider)).toEqual(['gemini', 'tavily'])
    expect(await keys.ofUser(ANN)).toEqual([{ botId: BOT, name: 'News', providers: ['gemini', 'tavily'] }])
    expect(await keys.ofUser(BOB)).toEqual([])
  })

  it('writes the state of a record only while it is the one kept, and moves a record only while it is the previous', async () => {
    await keys.save(ANN, key(BOT))

    await keys.setState(BOT, 'gemini', 'other-record', 'invalid')
    expect((await keys.list(BOT))[0]?.state).toBe('valid')
    await keys.setState(BOT, 'gemini', 'record-1', 'quota_used_up')
    expect((await keys.list(BOT))[0]?.state).toBe('quota_used_up')

    expect(await keys.ofOtherKeys('second', 5)).toHaveLength(1)
    await keys.replaceRecord({ ...key(BOT), record: 'moved', keyId: 'second' }, 'not-the-previous')
    expect(await keys.ofOtherKeys('second', 5)).toHaveLength(1)
    await keys.replaceRecord({ ...key(BOT), record: 'moved', keyId: 'second' }, 'record-1')
    expect(await keys.ofOtherKeys('second', 5)).toHaveLength(0)
    expect(await keys.recordOf(BOT, 'gemini')).toMatchObject({ record: 'moved' })
    expect(await keys.delete(BOT, 'gemini')).toBe(true)
    expect(await keys.delete(BOT, 'gemini')).toBe(false)
  })
})
