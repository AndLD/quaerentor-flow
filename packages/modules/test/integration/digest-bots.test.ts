import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, DigestChats, PrismaDigestBots } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createChatRepository } from '../../src/service-bot/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const at = new Date('2026-12-12T10:00:00Z')
const [channel] = ownerConfiguration.destinations
if (channel === undefined) throw new Error('the configuration has a destination')
const digest = { ...channel, id: 'digest', network: NETWORK.Digest, channel: DIGEST_CHANNEL }

describe('the bots of the digests against the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let bots: Bots
  let sweep: DigestChats
  let readersAllowed = true
  const ids = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-0000000000b${n}`)

  beforeAll(async () => {
    const test = await createTestDatabase('digest_bots')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
    let created = 0
    bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(new InMemoryJobQueue()),
      { now: () => at },
      () => ids[created++] ?? '',
      largeLimits()
    )
    sweep = new DigestChats(new PrismaDigestBots(database), bots, new RecordingNotifier(), { now: () => at }, () =>
      Promise.resolve(readersAllowed)
    )
    const make = (name: string, destinations: unknown[]): Promise<unknown> =>
      bots.create(ANN, { name, configuration: { ...ownerConfiguration, destinations } as never })
    await make('Only digest', [digest])
    await make('Channel and digest', [channel, digest])
    await make('Channel', [channel])
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('pauses the bot with the digest alone when no chat is joined, and brings it back when one is', async () => {
    const [only] = ids
    expect(await sweep.sweep()).toEqual({ paused: 1, resumed: 0 })
    expect(await database.bot.findUnique({ where: { id: only } })).toMatchObject({
      state: 'paused',
      pauseReason: 'no_chat'
    })
    expect(await new PrismaDigestBots(database).usersWithDigest()).toEqual([ANN.id])

    await createChatRepository(database).join({ userId: ANN.id, chatId: '424242', name: 'ann', joinedAt: at })
    expect(await sweep.sweep()).toEqual({ paused: 0, resumed: 1 })
    expect(await database.bot.findUnique({ where: { id: only } })).toMatchObject({ state: 'active', pauseReason: null })

    await createChatRepository(database).leaveOfUser(ANN.id)
    expect((await sweep.sweep()).paused).toBe(1)
  })

  it('keeps a bot with the digest alone going while an active reader can be reached, and pauses it when none can (task 27.2)', async () => {
    const [only] = ids
    await database.telegramReader.create({
      data: { telegramId: 5001n, name: 'r', language: 'uk', state: 'active', stateAt: at, joinedAt: at }
    })
    await database.readerBot.create({ data: { telegramId: 5001n, botId: only ?? '', addedAt: at } })
    expect(await sweep.sweep()).toEqual({ paused: 0, resumed: 1 })
    expect(await database.bot.findUnique({ where: { id: only } })).toMatchObject({ state: 'active', pauseReason: null })

    // The owner may not have readers now: the reader is a chat that cannot be reached
    readersAllowed = false
    expect((await sweep.sweep()).paused).toBe(1)
    readersAllowed = true
    expect((await sweep.sweep()).resumed).toBe(1)
    // The person stopped: nobody to reach
    await database.telegramReader.update({ where: { telegramId: 5001n }, data: { state: 'stopped' } })
    expect((await sweep.sweep()).paused).toBe(1)
  })
})
