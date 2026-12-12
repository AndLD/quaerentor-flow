import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const at = new Date('2026-12-12T10:00:00Z')
const later = new Date('2026-12-12T11:00:00Z')

const bot = (id: string, userId = ANN): StoredBot => ({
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

describe('the repositories of the users and the bots', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository

  beforeAll(async () => {
    const test = await createTestDatabase('bots')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    const users = new PrismaUserRepository(database)
    await users.ensure(ANN, at)
    await users.ensure(BOB, at)
  })

  beforeEach(async () => {
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("makes a user's record once, with the defaults, and keeps it", async () => {
    const users = new PrismaUserRepository(database)

    expect(await users.ensure(ANN, later)).toEqual({ id: ANN, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at })
  })

  it("keeps a bot's configuration and gives its user's bots only", async () => {
    await bots.create(bot('00000000-0000-4000-8000-0000000000b1'))
    await bots.create(bot('00000000-0000-4000-8000-0000000000b2', BOB))

    expect(await bots.find(ANN, '00000000-0000-4000-8000-0000000000b1')).toEqual(
      bot('00000000-0000-4000-8000-0000000000b1')
    )
    expect(await bots.find(ANN, '00000000-0000-4000-8000-0000000000b2')).toBeNull()
    expect(await bots.list(BOB)).toEqual([
      { id: '00000000-0000-4000-8000-0000000000b2', name: 'News', state: 'active', version: 1, updatedAt: at }
    ])
  })

  it('saves a version over the newest only, and tells a stale save from a missing bot', async () => {
    const id = '00000000-0000-4000-8000-0000000000b1'
    await bots.create(bot(id))
    const configuration = { ...ownerConfiguration, itemLimit: 10 }

    const saved = await bots.saveVersion(ANN, id, { version: 1, name: 'Renamed', configuration, at: later })

    expect(saved).toEqual({ ...bot(id), name: 'Renamed', version: 2, configuration, updatedAt: later })
    expect(await bots.saveVersion(ANN, id, { version: 1, name: 'x', configuration, at: later })).toBe('stale-version')
    expect(await bots.saveVersion(BOB, id, { version: 2, name: 'x', configuration, at: later })).toBe('not-found')
    expect(await bots.find(ANN, id)).toEqual(saved)
    expect(await database.botVersion.findMany({ where: { botId: id }, select: { version: true } })).toEqual([
      { version: 1 },
      { version: 2 }
    ])
  })

  it('marks a bot deleted, keeping its versions, and a paused bot reads as paused', async () => {
    const id = '00000000-0000-4000-8000-0000000000b1'
    await bots.create({ ...bot(id), state: 'paused' })

    expect(await bots.list(ANN)).toEqual([expect.objectContaining({ state: 'paused' })])
    expect(await bots.delete(BOB, id, later)).toBe(false)
    expect(await bots.delete(ANN, id, later)).toBe(true)
    expect(await bots.delete(ANN, id, later)).toBe(false)
    expect(await bots.find(ANN, id)).toBeNull()
    expect(await database.botVersion.count({ where: { botId: id } })).toBe(1)
  })
})
