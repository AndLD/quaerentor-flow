import { largeLimits } from '../support/plans/no-limits.js'
import { createUser } from '../support/accounts/create-user.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, RequestSecrets } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from '../../src/bots/infrastructure/prisma-request-secret-repository.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000c1'
const KEY = 'key-of-the-api-5678'
const at = new Date('2026-12-12T10:00:00Z')

describe('the secret headers of the data requests in the store', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('request_secrets')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN.id, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('are saved, opened by the runner, moved by a rotation, and replaced by a later save', async () => {
    const clock = { now: () => at }
    const bots = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(new InMemoryJobQueue()),
      clock,
      () => BOT_ID,
      largeLimits()
    )
    const configuration = {
      ...ownerConfiguration,
      topics: ownerConfiguration.topics.map((topic) => ({
        ...topic,
        fixedItems: topic.fixedItems.map((item) =>
          item.kind === 'api'
            ? { ...item, requests: item.requests.map((request) => ({ ...request, secretHeaders: ['X-Key'] })) }
            : item
        )
      }))
    }
    await bots.create(ANN, { name: 'Keyed', configuration })
    const store = new PrismaRequestSecretRepository(database)
    const target = { itemId: 'nbu-rates', requestId: 'usd', header: 'X-Key' }

    expect(
      (await new RequestSecrets(bots, store, new FakeCipher('old'), clock).save(ANN, BOT_ID, target, KEY)).ok
    ).toBe(true)
    const secrets = new RequestSecrets(bots, store, new FakeCipher('old'), clock)
    expect(await secrets.list(ANN, BOT_ID)).toEqual({
      ok: true,
      value: [{ name: 'nbu-rates/usd/x-key', hint: '…5678', updatedAt: at }]
    })
    expect(await secrets.list({ ...ANN, id: '00000000-0000-4000-8000-000000000000' }, BOT_ID)).toMatchObject({
      ok: false
    })
    const runner = new BotSecrets(new PrismaDestinationTokenRepository(database), store, new FakeCipher('new'))
    expect(await runner.headerOf(BOT_ID, 'nbu-rates', 'usd', 'x-key')).toBe(KEY)
    expect(await runner.headerOf(BOT_ID, 'nbu-rates', 'eur', 'x-key')).toBeNull()
    expect(await runner.rotate('new', 5)).toBe(1)
    expect(await runner.rotate('new', 5)).toBe(0)
    const row = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: BOT_ID, name: 'nbu-rates/usd/x-key' } }
    })
    expect(row).toMatchObject({ keyId: 'new', hint: '…5678', updatedAt: at })
    await store.replaceRecord(
      { botId: BOT_ID, name: row.name, record: 'stale', hint: '', keyId: 'x', at },
      'not the record'
    )
    expect(await store.recordOf(BOT_ID, row.name)).toBe(row.record)
    await new RequestSecrets(bots, store, new FakeCipher('new'), clock).save(ANN, BOT_ID, target, 'another-key-0000')
    expect(await runner.headerOf(BOT_ID, 'nbu-rates', 'usd', 'X-Key')).toBe('another-key-0000')
  })
})
