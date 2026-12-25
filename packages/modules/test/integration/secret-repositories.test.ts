import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-12T10:00:00Z')
const later = new Date('2026-12-12T11:00:00Z')

describe('the repositories of the secrets', () => {
  let database: Database
  let drop: () => Promise<void>
  let tokens: PrismaDestinationTokenRepository
  let keys: PrismaApiKeyRepository

  beforeAll(async () => {
    const test = await createTestDatabase('secrets')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    tokens = new PrismaDestinationTokenRepository(database)
    keys = new PrismaApiKeyRepository(database)
    await createUser(database, ANN, at)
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
  })

  beforeEach(async () => {
    await database.botSecret.deleteMany()
    await database.userApiKey.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("keep a destination's token by its record and hint, which the bot answers by its hint only", async () => {
    await tokens.save({ botId: BOT, destinationId: 'main', record: 'record-1', hint: '…aaaa', keyId: 'old', at })
    await tokens.save({ botId: BOT, destinationId: 'main', record: 'record-2', hint: '…bbbb', keyId: 'old', at: later })

    expect(await tokens.recordOf(BOT, 'main')).toBe('record-2')
    expect(await tokens.recordOf(BOT, 'other')).toBeNull()
    expect((await new PrismaBotRepository(database).find(ANN, BOT))?.tokens).toEqual([
      { destinationId: 'main', hint: '…bbbb', updatedAt: later }
    ])
    expect(await tokens.delete(BOT, 'main')).toBe(true)
    expect(await tokens.delete(BOT, 'main')).toBe(false)
  })

  it("drops a destination's token when a saved version no longer has the destination", async () => {
    const bots = new PrismaBotRepository(database)
    await tokens.save({ botId: BOT, destinationId: 'main', record: 'record', hint: '…aaaa', keyId: 'k', at })
    const bot = await bots.find(ANN, BOT)
    const version = bot?.version ?? 0

    const kept = await bots.saveVersion(ANN, BOT, {
      version,
      name: 'News',
      configuration: { ...ownerConfiguration, itemLimit: 9 },
      at
    })
    const without = await bots.saveVersion(ANN, BOT, {
      version: version + 1,
      name: 'News',
      configuration: { ...ownerConfiguration, itemLimit: 9, destinations: [] },
      at
    })

    expect(kept).toMatchObject({ tokens: [{ destinationId: 'main' }] })
    expect(without).toMatchObject({ tokens: [] })
    expect(await tokens.recordOf(BOT, 'main')).toBeNull()
  })

  it('give the records of older key pairs, and replace one only while it is unchanged', async () => {
    await tokens.save({ botId: BOT, destinationId: 'main', record: 'old-record', hint: '…aaaa', keyId: 'old', at })
    await tokens.save({ botId: BOT, destinationId: 'second', record: 'new-record', hint: '…bbbb', keyId: 'new', at })
    const [stale] = await tokens.ofOtherKeys('new', 10)
    if (stale === undefined) throw new Error('no record of an older key pair')

    expect(stale).toEqual({ botId: BOT, destinationId: 'main', record: 'old-record', hint: '…aaaa', keyId: 'old', at })
    await tokens.replaceRecord({ ...stale, record: 'moved', keyId: 'new' }, 'something else')
    expect(await tokens.recordOf(BOT, 'main')).toBe('old-record')
    await tokens.replaceRecord({ ...stale, record: 'moved', keyId: 'new' }, 'old-record')
    expect(await tokens.recordOf(BOT, 'main')).toBe('moved')
    expect(await tokens.ofOtherKeys('new', 10)).toEqual([])
  })

  it("keep a user's keys by provider, and rotate them as the tokens", async () => {
    await keys.save({
      userId: ANN,
      provider: 'tavily',
      record: 'tavily-record',
      hint: '…aaaa',
      keyId: 'old',
      state: 'valid',
      at
    })
    await keys.save({
      userId: ANN,
      provider: 'gemini',
      record: 'gemini-record',
      hint: '…bbbb',
      keyId: 'new',
      state: 'valid',
      at: later
    })

    expect((await keys.list(ANN)).map((key) => [key.provider, key.hint, key.at])).toEqual([
      ['gemini', '…bbbb', later],
      ['tavily', '…aaaa', at]
    ])
    expect(await keys.recordOf(ANN, 'tavily')).toBe('tavily-record')
    expect(await keys.recordOf(ANN, 'other')).toBeNull()
    const [stale] = await keys.ofOtherKeys('new', 10)
    if (stale === undefined) throw new Error('no key of an older key pair')
    expect(stale.provider).toBe('tavily')
    await keys.replaceRecord({ ...stale, record: 'moved', keyId: 'new' }, 'tavily-record')
    expect(await keys.recordOf(ANN, 'tavily')).toBe('moved')
    // A finding of a run lands on the record it used only
    await keys.setState(ANN, 'tavily', 'tavily-record', 'invalid')
    expect((await keys.list(ANN)).map(({ state }) => state)).toEqual(['valid', 'valid'])
    await keys.setState(ANN, 'tavily', 'moved', 'quota_used_up')
    expect((await keys.list(ANN)).map(({ state }) => state)).toEqual(['valid', 'quota_used_up'])
    expect(await keys.delete(ANN, 'tavily')).toBe(true)
    expect(await keys.delete(ANN, 'tavily')).toBe(false)
  })
})
