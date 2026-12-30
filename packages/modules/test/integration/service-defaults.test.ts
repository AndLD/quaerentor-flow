import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import {
  readStoredDefaults,
  saveDefaultSchedule,
  saveNewBotSearch,
  savePlanLimits,
  storedNewBotSearch,
  storedPlanLimits,
  storedSchedule
} from '../../src/service-defaults/index.js'
import { createTestDatabase } from './support/test-database.js'

const NOW = new Date('2026-12-23T12:00:00Z')
const FREE = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}

describe('the defaults of the service in the store', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('service_defaults')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has none before a first change, so that the code’s stand', async () => {
    expect(await readStoredDefaults(database)).toEqual({ schedule: undefined, newBotSearch: undefined, planLimits: {} })
    expect(await storedNewBotSearch(database)()).toEqual({ googleNews: true, bingNews: false })
    expect(await storedSchedule(database)()).toBeUndefined()
    expect(await storedPlanLimits(database)('free')).toBeUndefined()
  })

  it('keeps the schedule and the limits of each plan apart, one change leaving the other as it was', async () => {
    await savePlanLimits(database, 'free', { ...FREE, bots: 4 }, NOW)
    expect(await storedSchedule(database)()).toBeUndefined()

    await saveDefaultSchedule(database, { times: ['07:00', '19:00'] }, NOW)
    await savePlanLimits(database, 'plus', { ...FREE, bots: 9 }, NOW)

    expect(await storedSchedule(database)()).toEqual({ times: ['07:00', '19:00'] })
    expect(await storedPlanLimits(database)('free')).toEqual({ ...FREE, bots: 4 })
    expect(await storedPlanLimits(database)('plus')).toEqual({ ...FREE, bots: 9 })
  })

  it('reads the limits of a plan saved before the sentence length as 500, and keeps one that was saved with it', async () => {
    const before = Object.fromEntries(
      Object.entries(FREE).filter(([name]) => name !== 'sentenceLength' && name !== 'guestsPerBot')
    )
    await database.serviceDefaults.update({
      where: { id: 1 },
      data: {
        planLimits: {
          free: { ...before, bots: 4 },
          plus: { ...FREE, sentenceLength: 4000 },
          pro: { ...FREE, sentenceLength: 9000 }
        }
      }
    })

    expect(await storedPlanLimits(database)('free')).toEqual({ ...FREE, bots: 4 })
    expect(await storedPlanLimits(database)('plus')).toEqual({ ...FREE, sentenceLength: 4000 })
    // A length that no plan may have is read as the default
    expect(await storedPlanLimits(database)('pro')).toEqual(FREE)
  })

  it('counts a part that no longer fits its form as none, and a plan that does as the others', async () => {
    await database.serviceDefaults.update({
      where: { id: 1 },
      data: {
        schedule: { times: ['10:00', '10:30'] },
        planLimits: { free: { bots: -1 }, plus: { ...FREE, bots: 9 }, gone: 3 }
      }
    })

    expect(await readStoredDefaults(database)).toEqual({
      schedule: undefined,
      newBotSearch: undefined,
      planLimits: { plus: { ...FREE, bots: 9 } }
    })
    await database.serviceDefaults.update({ where: { id: 1 }, data: { planLimits: [] } })
    expect((await readStoredDefaults(database)).planLimits).toEqual({})
  })

  it('keeps the search services of a new bot apart from the rest, and reads a pair that no longer fits as the code’s', async () => {
    await saveNewBotSearch(database, { googleNews: true, bingNews: true }, NOW)
    expect(await storedNewBotSearch(database)()).toEqual({ googleNews: true, bingNews: true })
    await database.serviceDefaults.update({
      where: { id: 1 },
      data: { newBotSearch: { googleNews: false, bingNews: false } }
    })
    expect(await storedNewBotSearch(database)()).toEqual({ googleNews: true, bingNews: false })
    await database.serviceDefaults.update({
      where: { id: 1 },
      data: { newBotSearch: { googleNews: false, bingNews: true } }
    })
    expect(await storedNewBotSearch(database)()).toEqual({ googleNews: false, bingNews: true })
    await saveNewBotSearch(database, { googleNews: true, bingNews: false }, NOW)
  })
})
