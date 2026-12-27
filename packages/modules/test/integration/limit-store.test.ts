import { RUN_STATE } from '@quaerentor/kernel'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { UserLimits } from '../../src/plans/application/user-limits.js'
import { PrismaLimitStore } from '../../src/plans/infrastructure/prisma-limit-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const NOBODY = '00000000-0000-4000-8000-0000000000ff'
const at = new Date('2026-12-12T10:00:00Z')
const HOUR = 60 * 60 * 1000

describe("the store of the users' limits", () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaLimitStore
  let bots: PrismaBotRepository

  const botOf = (id: string, userId: string): Parameters<PrismaBotRepository['create']>[0] => ({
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
  const runOf = (
    id: string,
    botId: string,
    userId: string,
    state: string,
    createdAt: Date,
    trigger = 'manual'
  ): Promise<unknown> =>
    database.run.create({
      data: {
        id,
        botId,
        userId,
        botVersion: 1,
        runnerGroup: 'default',
        trigger,
        state,
        stages: {},
        createdAt,
        updatedAt: createdAt
      }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('limits')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaLimitStore(database)
    bots = new PrismaBotRepository(database)
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('has a user on the free plan with no override, and nobody for a user who is not there', async () => {
    expect(await store.recordOf(ANN)).toEqual({ plan: 'free', override: {} })
    expect(await store.recordOf(NOBODY)).toBeNull()
  })

  it('keeps an override, replaces it by the next one, and clears it by an empty one', async () => {
    expect(await store.saveOverride(ANN, { bots: 3, retentionDays: 30 }, at)).toBe(true)
    expect((await store.recordOf(ANN))?.override).toEqual({ bots: 3, retentionDays: 30 })
    expect(await store.saveOverride(ANN, { runsPer24Hours: 9 }, at)).toBe(true)
    expect((await store.recordOf(ANN))?.override).toEqual({ runsPer24Hours: 9 })
    expect(await store.saveOverride(ANN, {}, at)).toBe(true)
    expect((await store.recordOf(ANN))?.override).toEqual({})
    expect(await store.saveOverride(NOBODY, { bots: 3 }, at)).toBe(false)
    expect((await store.recordOf(BOB))?.override).toEqual({})
  })

  it('keeps a limit that is unlimited by its name beside the numbers, and a limit that is a number or none again by the next save', async () => {
    expect(
      await store.saveOverride(BOB, { bots: 'unlimited', retentionDays: 30, dataRequestTestsPerDay: 'unlimited' }, at)
    ).toBe(true)
    expect((await store.recordOf(BOB))?.override).toEqual({
      bots: 'unlimited',
      retentionDays: 30,
      dataRequestTestsPerDay: 'unlimited'
    })
    expect(await store.saveOverride(BOB, { bots: 7, dataRequestTestsPerDay: 50 }, at)).toBe(true)
    expect((await store.recordOf(BOB))?.override).toEqual({ bots: 7, dataRequestTestsPerDay: 50 })
    expect(await store.saveOverride(BOB, {}, at)).toBe(true)
    expect((await store.recordOf(BOB))?.override).toEqual({})
  })

  it('keeps the longest sentence by its column, and reads a value that cannot be one as left out', async () => {
    expect(await store.saveOverride(BOB, { sentenceLength: 2500, bots: 2 }, at)).toBe(true)
    expect((await store.recordOf(BOB))?.override).toEqual({ sentenceLength: 2500, bots: 2 })

    await database.userLimitOverride.update({
      where: { userId: BOB },
      data: { sentenceLength: 9000, unlimited: ['bots'] }
    })
    expect((await store.recordOf(BOB))?.override).toEqual({ bots: 'unlimited' })
    await database.userLimitOverride.update({
      where: { userId: BOB },
      data: { sentenceLength: null, unlimited: ['sentenceLength'] }
    })
    expect((await store.recordOf(BOB))?.override).toEqual({ bots: 2 })
    expect(await store.saveOverride(BOB, {}, at)).toBe(true)
  })

  it('lets a user whose bots are unlimited have more than any number, and a limited one has no more than their number', async () => {
    const CAL = '00000000-0000-4000-8000-00000000000c'
    await createUser(database, CAL, at)
    for (const number of [1, 2, 3]) {
      expect(await bots.create(botOf(`00000000-0000-4000-8000-0000000000e${String(number)}`, CAL), 'unlimited')).toBe(
        true
      )
    }
    expect(await bots.create(botOf('00000000-0000-4000-8000-0000000000e4', CAL), 3)).toBe(false)
    expect(await store.countBots(CAL)).toBe(3)
  })

  it("counts a user's bots that are not deleted, and their runs of the window that started", async () => {
    expect(await bots.create(botOf('00000000-0000-4000-8000-0000000000b1', ANN), 5)).toBe(true)
    expect(await bots.create(botOf('00000000-0000-4000-8000-0000000000b2', ANN), 5)).toBe(true)
    await bots.delete(ANN, '00000000-0000-4000-8000-0000000000b2', at)
    await runOf(
      '00000000-0000-4000-8000-0000000000c1',
      '00000000-0000-4000-8000-0000000000b1',
      ANN,
      RUN_STATE.Published,
      at
    )
    await runOf(
      '00000000-0000-4000-8000-0000000000c2',
      '00000000-0000-4000-8000-0000000000b1',
      ANN,
      RUN_STATE.Skipped,
      at
    )
    await runOf(
      '00000000-0000-4000-8000-0000000000c3',
      '00000000-0000-4000-8000-0000000000b1',
      ANN,
      RUN_STATE.Published,
      new Date(at.getTime() - 25 * HOUR)
    )

    // A test run has limits of its own, and is not one of the plan's runs (record 0013)
    await runOf(
      '00000000-0000-4000-8000-0000000000c4',
      '00000000-0000-4000-8000-0000000000b1',
      ANN,
      RUN_STATE.Previewed,
      at,
      'test'
    )

    expect(await store.countBots(ANN)).toBe(1)
    expect(await store.countBots(BOB)).toBe(0)
    expect(await store.countRuns(ANN, new Date(at.getTime() - 24 * HOUR))).toBe(1)
    expect(await store.countRuns(BOB, new Date(at.getTime() - 24 * HOUR))).toBe(0)
  })

  it('shows the usage of a user through the facade, with the override raising what they may do', async () => {
    const limits = new UserLimits(store, { now: () => new Date(at.getTime() + HOUR) })

    expect(await limits.usageOf(ANN)).toMatchObject({ botsUsed: 1, runsUsed: 1, runsLeft: 1 })
    await limits.setOverride(ANN, { runsPer24Hours: 10 })
    expect(await limits.usageOf(ANN)).toMatchObject({ runsUsed: 1, runsLeft: 9 })
  })

  it('allows one bot of two requests at once to a user with a limit of one', async () => {
    const created = await Promise.all([
      bots.create(botOf('00000000-0000-4000-8000-0000000000d1', BOB), 1),
      bots.create(botOf('00000000-0000-4000-8000-0000000000d2', BOB), 1)
    ])

    expect(created.filter(Boolean)).toHaveLength(1)
    expect(await store.countBots(BOB)).toBe(1)
  })
})
