import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { PrismaBotDraftRepository } from '../../src/bots/infrastructure/prisma-bot-draft-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { type SettingsReadings, UnreadableBotError } from '../../src/bots/application/settings-readings.js'
import type { StoredBot } from '../../src/bots/index.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

// I-179: the settings of one bot that this version cannot read must not stop the schedules, the retention and the list of the others.

const ANN = '00000000-0000-4000-8000-00000000000a'
const GOOD = '00000000-0000-4000-8000-0000000000b1'
const NEWER = '00000000-0000-4000-8000-0000000000b2'
const BROKEN = '00000000-0000-4000-8000-0000000000b3'
const at = new Date('2026-12-12T10:00:00Z')
const later = new Date('2026-12-12T11:00:00Z')

const withRetention = { ...ownerConfiguration, retention: { enabled: true, days: 30 } }

const bot = (id: string, createdAt: Date): StoredBot => ({
  id,
  userId: ANN,
  name: id.slice(-2),
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: withRetention,
  tokens: [],
  createdAt,
  updatedAt: createdAt
})

describe('the settings of a bot that this version cannot read (I-179)', () => {
  let database: Database
  let drop: () => Promise<void>
  let found: { unreadable: string[]; ignored: [string, readonly string[]][] }
  let readings: SettingsReadings
  let bots: PrismaBotRepository

  beforeAll(async () => {
    const test = await createTestDatabase('unreadable_settings')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
  })

  beforeEach(async () => {
    await database.botDraft.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    found = { unreadable: [], ignored: [] }
    readings = {
      ignored: (botId, fields) => void found.ignored.push([botId, fields]),
      unreadable: (botId) => Promise.resolve(void found.unreadable.push(botId))
    }
    bots = new PrismaBotRepository(database, readings)
    // A good bot; one saved by a newer version, with a field that this one does not know; one with a language that this one does not know
    await bots.create(bot(GOOD, at), 10)
    await bots.create(bot(NEWER, new Date(at.getTime() + 1)), 10)
    await bots.create(bot(BROKEN, new Date(at.getTime() + 2)), 10)
    await store(NEWER, { ...withRetention, pinnedBy: 'a newer version' })
    await store(BROKEN, { ...withRetention, language: 'klingon' })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const store = (botId: string, configuration: object): Promise<unknown> =>
    database.botVersion.update({ where: { botId_version: { botId, version: 1 } }, data: { configuration } })

  it('keeps the schedules of the other bots, and leaves the bot out, telling it', async () => {
    const schedules = await bots.activeSchedules()

    expect(schedules.map(({ id }) => id).sort()).toEqual([GOOD, NEWER])
    expect(schedules.every(({ times }) => times.length > 0)).toBe(true)
    expect(found.unreadable).toEqual([BROKEN])
  })

  it('keeps the retention of the other bots, and applies none to the bot that it cannot read', async () => {
    const kept = await bots.keptBots()

    expect(kept.map(({ botId }) => botId).sort()).toEqual([GOOD, NEWER])
    expect(found.unreadable).toEqual([BROKEN])
    // Nothing is deleted for it: not its row, not its version
    expect(await database.botVersion.count({ where: { botId: BROKEN } })).toBe(1)
  })

  it('lists every bot of the user, the one that cannot be read marked and with no schedule', async () => {
    const listed = await bots.list(ANN)

    expect(listed.map(({ id }) => id)).toEqual([GOOD, NEWER, BROKEN])
    expect(listed[1]).toMatchObject({ times: ['07:00', '16:00'], live: true })
    expect(listed[2]).toEqual(expect.objectContaining({ unreadable: true, id: BROKEN, name: 'b3' }))
    expect(listed[2]).not.toHaveProperty('times')
  })

  it('leaves out a field of a newer version in reading, and says so', async () => {
    const read = await bots.find(ANN, NEWER)

    expect(read?.configuration).toEqual(withRetention)
    expect(found.ignored).toEqual([[NEWER, ['pinnedBy']]])
    expect(await bots.configurationOf(NEWER, 1)).toEqual(withRetention)
  })

  it('refuses a reader of one bot with the error of that bot, and writes nothing', async () => {
    await expect(bots.find(ANN, BROKEN)).rejects.toThrow(UnreadableBotError)
    await expect(bots.configurationOf(BROKEN, 1)).rejects.toMatchObject({ botId: BROKEN })
    expect(found.unreadable).toEqual([BROKEN, BROKEN])
    expect(await database.botVersion.count({ where: { botId: BROKEN } })).toBe(1)
  })

  it('drops the unknown field with the next save, which is the version going back and forth', async () => {
    const changed = { ...withRetention, itemLimit: 4 }
    const saved = await bots.saveVersion(ANN, NEWER, { version: 1, configuration: changed, at: later })

    expect(saved).toMatchObject({ version: 2, configuration: changed })
    const stored = await database.botVersion.findUniqueOrThrow({
      where: { botId_version: { botId: NEWER, version: 2 } }
    })
    expect(stored.configuration).not.toHaveProperty('pinnedBy')
    // The version that was stored is not rewritten by a read
    const first = await database.botVersion.findUniqueOrThrow({
      where: { botId_version: { botId: NEWER, version: 1 } }
    })
    expect(first.configuration).toHaveProperty('pinnedBy')
  })

  it('reads a draft by the same rule', async () => {
    const drafts = new PrismaBotDraftRepository(database, readings)
    await database.botDraft.create({
      data: {
        botId: NEWER,
        baseVersion: 1,
        revision: 1,
        configuration: { ...withRetention, extra: 1 },
        createdAt: at,
        updatedAt: at
      }
    })
    await database.botDraft.create({
      data: {
        botId: BROKEN,
        baseVersion: 1,
        revision: 1,
        configuration: { language: 'klingon' },
        createdAt: at,
        updatedAt: at
      }
    })

    expect((await drafts.find(ANN, NEWER))?.configuration).toEqual(withRetention)
    await expect(drafts.find(ANN, BROKEN)).rejects.toThrow(UnreadableBotError)
  })
})
