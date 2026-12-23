import { randomUUID } from 'node:crypto'
import { PrismaRunnerStore } from '../../src/admin-operations/infrastructure/prisma-runner-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

describe('the store of the runner groups', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaRunnerStore
  const day = (date: number): Date => new Date(Date.UTC(2026, 11, date, 10))
  const user = randomUUID()
  const bots = {
    first: randomUUID(),
    second: randomUUID(),
    paused: randomUUID(),
    gone: randomUUID(),
    other: randomUUID()
  }

  beforeAll(async () => {
    const test = await createTestDatabase('runner_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaRunnerStore(database)
    await database.user.create({
      data: { id: user, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: day(1) }
    })
    for (const [id, name, state, runnerGroup, created, deletedAt] of [
      [bots.first, 'First', 'active', 'web', 1, null],
      [bots.second, 'Second', 'active', 'web', 2, null],
      [bots.paused, 'Paused', 'paused', 'web', 3, null],
      [bots.gone, 'Gone', 'active', 'old', 4, day(9)],
      [bots.other, 'Other', 'active', 'default', 5, null]
    ] as const) {
      await database.bot.create({
        data: {
          id,
          userId: user,
          name,
          state,
          version: 1,
          runnerGroup,
          createdAt: day(created),
          updatedAt: day(created),
          deletedAt
        }
      })
    }
    // Only a bot with a version can be read whole
    await database.botVersion.create({
      data: { botId: bots.first, version: 1, configuration: ownerConfiguration, createdAt: day(1) }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts the bots of each group by state, a deleted bot and its group left out', async () => {
    const groups = [...(await store.groups())].sort((a, b) => a.group.localeCompare(b.group))

    expect(groups).toEqual([
      { group: 'default', active: 1, paused: 0 },
      { group: 'web', active: 2, paused: 1 }
    ])
  })

  it("pages a group's bots, the newest first, with their owners", async () => {
    const first = await store.botsOf('web', null, 2)
    expect(first.map(({ name }) => name)).toEqual(['Paused', 'Second'])
    expect(first[0]).toMatchObject({ state: 'paused', ownerId: user, ownerEmail: 'ann@example.com' })

    const [last] = first.slice(-1)
    const rest = await store.botsOf('web', last ? { createdAt: last.createdAt, id: last.id } : null, 2)
    expect(rest.map(({ name }) => name)).toEqual(['First'])
    expect(await store.botsOf('old', null, 5)).toEqual([])
  })

  it("moves a bot that is not deleted to another group and tells the one it left, and no other bot's", async () => {
    const repository = new PrismaBotRepository(database)

    const moved = await repository.setRunnerGroup(bots.first, 'edge', day(10))

    expect(moved).toMatchObject({ before: 'web', bot: { id: bots.first, runnerGroup: 'edge', updatedAt: day(10) } })
    expect((await store.botsOf('edge', null, 5)).map(({ name }) => name)).toEqual(['First'])
    expect(await repository.setRunnerGroup(bots.gone, 'edge', day(10))).toBeNull()
    expect(await repository.setRunnerGroup(randomUUID(), 'edge', day(10))).toBeNull()
  })
})
