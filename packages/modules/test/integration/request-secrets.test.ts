import type { SecretPlace } from '@quaerentor/kernel'
import { requestSecretPlace } from '../../src/bots/application/token-place.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { createUser } from '../support/accounts/create-user.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, RequestSecrets } from '../../src/bots/index.js'
import { PrismaBotDraftRepository } from '../../src/bots/infrastructure/prisma-bot-draft-repository.js'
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
/** The origin of the requests of the bot's fixed item. */
const ORIGINS = ['https://bank.gov.ua']
const at = new Date('2026-12-12T10:00:00Z')

describe('the secrets of the data requests in the store', () => {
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

  it('are saved, opened by the runner, moved by a rotation, replaced and taken away', async () => {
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
            ? {
                ...item,
                requests: item.requests.map((request) => ({ ...request, headers: { 'X-Key': '{secret:X_KEY}' } }))
              }
            : item
        )
      }))
    }
    await bots.create(ANN, { name: 'Keyed', configuration })
    const store = new PrismaRequestSecretRepository(database)
    const drafts = new PrismaBotDraftRepository(database)
    const secretsOf = (cipher: FakeCipher): RequestSecrets => new RequestSecrets(bots, store, cipher, clock, drafts)

    expect((await secretsOf(new FakeCipher('old')).save(ANN, BOT_ID, 'X_KEY', KEY, ORIGINS)).ok).toBe(true)
    const secrets = secretsOf(new FakeCipher('old'))
    expect(await secrets.list(ANN, BOT_ID)).toEqual({
      ok: true,
      value: [{ name: 'X_KEY', hint: '…5678', updatedAt: at, origins: ORIGINS, unbound: [] }]
    })
    expect(await secrets.list({ ...ANN, id: '00000000-0000-4000-8000-000000000000' }, BOT_ID)).toMatchObject({
      ok: false
    })
    const runner = new BotSecrets(new PrismaDestinationTokenRepository(database), store, new FakeCipher('new'))
    expect(await runner.secretOf(BOT_ID, 'X_KEY')).toEqual({ value: KEY, origins: ORIGINS })
    expect(await runner.secretOf(BOT_ID, 'OTHER')).toBeNull()
    expect(await runner.rotate('new', 5)).toBe(1)
    expect(await runner.rotate('new', 5)).toBe(0)
    const row = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: BOT_ID, name: 'X_KEY' } }
    })
    expect(row).toMatchObject({ keyId: 'new', hint: '…5678', updatedAt: at })
    await store.replaceRecord(
      { botId: BOT_ID, name: row.name, record: 'stale', hint: '', keyId: 'x', origins: null, at },
      'not the record'
    )
    expect(await store.recordOf(BOT_ID, row.name)).toBe(row.record)
    await secretsOf(new FakeCipher('new')).save(ANN, BOT_ID, 'X_KEY', 'another-key-0000', ORIGINS)
    expect(await runner.secretOf(BOT_ID, 'X_KEY')).toEqual({ value: 'another-key-0000', origins: ORIGINS })

    // A request uses the name, so it stays; one that no request uses goes
    expect(await secrets.remove(ANN, BOT_ID, 'X_KEY')).toMatchObject({ ok: false, error: { failure: 'in-use' } })
    await secretsOf(new FakeCipher('new')).save(ANN, BOT_ID, 'UNUSED', KEY, ORIGINS)
    expect(await secrets.remove(ANN, BOT_ID, 'UNUSED')).toEqual({ ok: true, value: undefined })
    expect(await runner.secretOf(BOT_ID, 'UNUSED')).toBeNull()
    // A row of the older form is not listed
    await store.save({
      botId: BOT_ID,
      name: 'nbu-rates/usd/x-key',
      record: 'r',
      hint: 'h',
      keyId: 'old',
      origins: null,
      at
    })
    const listed = await secrets.list(ANN, BOT_ID)
    expect(listed.ok ? listed.value.map((one) => one.name) : []).toEqual(['X_KEY'])
  })

  it('are bound once to the origins of the newest settings of their bot, and the move done twice changes nothing more', async () => {
    await database.requestSecret.deleteMany()
    const store = new PrismaRequestSecretRepository(database)
    const cipher = new FakeCipher('old')
    const runner = new BotSecrets(new PrismaDestinationTokenRepository(database), store, cipher)
    const place = (name: string): SecretPlace => requestSecretPlace(BOT_ID, name)
    // Kept before 22.2: the value alone, no origins; the bot's settings use X_KEY, and nothing uses OLD_ONE
    for (const name of ['X_KEY', 'OLD_ONE']) {
      await store.save({
        botId: BOT_ID,
        name,
        record: cipher.encrypt(KEY, place(name)),
        hint: '…5678',
        keyId: 'old',
        origins: null,
        at
      })
    }
    expect(await store.ofUnbound(10)).toHaveLength(2)

    expect(await runner.bindStored(10)).toEqual({ moved: 2, failed: 0 })
    expect(await runner.secretOf(BOT_ID, 'X_KEY')).toEqual({ value: KEY, origins: ORIGINS })
    expect(await runner.secretOf(BOT_ID, 'OLD_ONE')).toEqual({ value: KEY, origins: [] })
    const bound = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: BOT_ID, name: 'X_KEY' } }
    })
    expect(bound.origins).toEqual(ORIGINS)
    expect(bound.record).not.toContain(KEY)

    // The second run finds nothing, and leaves the records as they are
    expect(await runner.bindStored(10)).toEqual({ moved: 0, failed: 0 })
    expect(await store.recordOf(BOT_ID, 'X_KEY')).toBe(bound.record)

    // A save that comes between the read and the write of the move is kept
    const [stale] = await store.ofBound(10)
    if (stale === undefined) throw new Error('A bound secret is expected')
    expect(await store.bind({ ...stale, origins: ['https://elsewhere.test'] }, stale.record)).toBe(false)
    expect(await store.bind({ ...stale, origins: ['https://elsewhere.test'] }, 'not the record')).toBe(false)

    // The way back gives the form of 0.2.10, and the move forward binds again
    expect(await runner.unbindStored(10)).toEqual({ moved: 2, failed: 0 })
    expect(cipher.decrypt((await store.recordOf(BOT_ID, 'X_KEY')) ?? '', place('X_KEY'))).toBe(KEY)
    expect(await runner.unbindStored(10)).toEqual({ moved: 0, failed: 0 })
    expect(await store.ofUnbound(10)).toHaveLength(2)
    expect(await runner.bindStored(10)).toEqual({ moved: 2, failed: 0 })
    expect(await runner.secretOf(BOT_ID, 'X_KEY')).toEqual({ value: KEY, origins: ORIGINS })
  })

  it('keeps a secret with no origins as one, and reads the newest settings of a bot that is not there as nothing', async () => {
    await database.requestSecret.deleteMany()
    const store = new PrismaRequestSecretRepository(database)
    const sealed = { botId: BOT_ID, name: 'LEGACY', record: 'r', hint: '…1', keyId: 'old', at }
    await store.save({ ...sealed, origins: null })
    await store.save({ ...sealed, name: 'BOUND', origins: [] })
    // A row whose copy of the origins is not a list is read as none
    await database.$executeRaw`update request_secrets set origins = '"nonsense"'::jsonb where name = 'BOUND'`

    expect((await store.ofBot(BOT_ID)).map(({ name, origins }) => [name, origins])).toEqual([
      ['BOUND', null],
      ['LEGACY', null]
    ])
    expect((await store.ofOtherKeys('current', 10)).map(({ origins }) => origins)).toEqual([null, null])
    expect((await store.ofUnbound(10)).map(({ name }) => name)).toEqual(['LEGACY'])
    expect(await store.newestSettingsOf('00000000-0000-4000-8000-0000000000ff')).toBeNull()
    expect(await store.newestSettingsOf(BOT_ID)).not.toBeNull()
    expect(await store.unbind({ ...sealed, origins: null }, 'r')).toBe(true)
    expect(await store.bind({ ...sealed, origins: null }, 'r')).toBe(true)
  })
})
