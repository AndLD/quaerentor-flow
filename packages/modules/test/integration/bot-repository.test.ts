import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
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

describe('the repository of the bots', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: PrismaBotRepository

  beforeAll(async () => {
    const test = await createTestDatabase('bots')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    bots = new PrismaBotRepository(database)
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
  })

  beforeEach(async () => {
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("keeps a bot's configuration and gives its user's bots only", async () => {
    await bots.create(bot('00000000-0000-4000-8000-0000000000b1'), 10)
    await bots.create(bot('00000000-0000-4000-8000-0000000000b2', BOB), 10)

    expect(await bots.find(ANN, '00000000-0000-4000-8000-0000000000b1')).toEqual(
      bot('00000000-0000-4000-8000-0000000000b1')
    )
    expect(await bots.find(ANN, '00000000-0000-4000-8000-0000000000b2')).toBeNull()
    expect(await bots.list(BOB)).toEqual([
      {
        live: true,
        offDigest: false,
        id: '00000000-0000-4000-8000-0000000000b2',
        name: 'News',
        state: 'active',
        version: 1,
        updatedAt: at,
        times: ['07:00', '16:00'],
        timeZone: 'Europe/Kyiv'
      }
    ])
  })

  it('saves a version over the newest only, and tells a stale save from a missing bot', async () => {
    const id = '00000000-0000-4000-8000-0000000000b1'
    await bots.create(bot(id), 10)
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

  it('renames a bot of the user only, as a version of its own with the settings it had, and lists the schedule of the newest version', async () => {
    const id = '00000000-0000-4000-8000-0000000000b1'
    await bots.create(bot(id), 10)
    await bots.saveVersion(ANN, id, {
      version: 1,
      name: 'News',
      configuration: { ...ownerConfiguration, schedule: { times: ['09:00'] } },
      at
    })

    expect(await bots.rename(BOB, id, 'Mine', later)).toBeNull()
    expect(await bots.rename(ANN, id, 'Daily', later)).toMatchObject({ name: 'Daily', version: 3, updatedAt: later })
    expect(await bots.rename(ANN, id, 'Daily', later)).toMatchObject({ version: 3 })
    expect(await bots.list(ANN)).toMatchObject([{ name: 'Daily', times: ['09:00'] }])
    expect(
      await database.botVersion.findMany({
        where: { botId: id },
        orderBy: { version: 'asc' },
        select: { version: true, author: true, changes: true }
      })
    ).toEqual([
      { version: 1, author: 'user', changes: [] },
      { version: 2, author: 'user', changes: ['settings'] },
      { version: 3, author: 'user', changes: ['name'] }
    ])
  })

  it('marks a bot deleted, keeping its versions, and a paused bot reads as paused', async () => {
    const id = '00000000-0000-4000-8000-0000000000b1'
    await bots.create({ ...bot(id), state: 'paused' }, 10)

    expect(await bots.list(ANN)).toEqual([expect.objectContaining({ state: 'paused' })])
    expect(await bots.delete(BOB, id, later)).toBe(false)
    expect(await bots.delete(ANN, id, later)).toBe(true)
    expect(await bots.delete(ANN, id, later)).toBe(false)
    expect(await bots.find(ANN, id)).toBeNull()
    expect(await database.botVersion.count({ where: { botId: id } })).toBe(1)
  })
})
