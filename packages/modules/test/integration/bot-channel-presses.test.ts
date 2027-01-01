import type { Clock } from '@quaerentor/kernel'
import { PrismaChannelPresses } from '../../src/bots-library/infrastructure/prisma-channel-presses.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2027-01-08T10:00:00Z')
const clock: Clock = { now: () => at }
const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'

describe('the presses of the buttons of the channels of public bots (I-243)', () => {
  let database: Database
  let drop: () => Promise<void>
  let presses: PrismaChannelPresses

  beforeAll(async () => {
    const test = await createTestDatabase('bot_channel_presses')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    presses = new PrismaChannelPresses(database)
    await createUser(database, ANN, clock.now())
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

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts one number for each channel and day, and only that', async () => {
    await presses.count(BOT, 'news', '2027-01-08')
    await presses.count(BOT, 'news', '2027-01-08')
    await presses.count(BOT, 'news', '2027-01-09')
    await presses.count(BOT, 'club', '2027-01-08')

    const rows = await database.botChannelPress.findMany({ orderBy: [{ destinationId: 'asc' }, { day: 'asc' }] })

    expect(rows.map((row) => [row.destinationId, row.day.toISOString().slice(0, 10), row.presses])).toEqual([
      ['club', '2027-01-08', 1],
      ['news', '2027-01-08', 2],
      ['news', '2027-01-09', 1]
    ])
  })

  it('goes with the bot when the bot is deleted', async () => {
    await database.bot.delete({ where: { id: BOT } })

    expect(await database.botChannelPress.count()).toBe(0)
  })
})
