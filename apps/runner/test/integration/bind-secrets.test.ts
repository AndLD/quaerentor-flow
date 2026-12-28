import { type Logger, type SecretPlace } from '@quaerentor/kernel'
import { createBotSecrets } from '@quaerentor/modules/bots'
import { createDatabase, type Database, migrateDatabase } from '@quaerentor/modules/database'
import { FakeCipher } from '../../../../packages/modules/test/support/fake-cipher.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { moveStoredSecrets } from '../../src/bind-secrets.js'

// The move of the keys of the data requests that a runner makes when it starts (task 22.2), on a real store. Needs Docker (the runner's PostgreSQL).

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000c2'
const KEY = 'key-of-the-api-5678'
const at = new Date('2026-12-12T10:00:00Z')
const place: SecretPlace = { table: 'request_secrets', rowId: `${BOT}/X_KEY`, field: 'value' }

/** The owner's configuration, with the secret `X_KEY` in a header of each request of its API item. */
const configuration = {
  ...ownerConfiguration,
  topics: ownerConfiguration.topics.map((topic) => ({
    ...topic,
    fixedItems: topic.fixedItems.map((item) =>
      item.kind === 'api'
        ? { ...item, requests: item.requests.map((one) => ({ ...one, headers: { 'X-Key': '{secret:X_KEY}' } })) }
        : item
    )
  }))
}

describe('the move of the keys of the data requests when a runner starts', () => {
  let database: Database
  let drop: () => Promise<void>
  const lines: unknown[][] = []
  const log = {
    debug: () => undefined,
    info: (...parts: unknown[]) => lines.push(parts),
    warn: () => undefined,
    error: () => undefined
  } as unknown as Logger

  beforeAll(async () => {
    const server = process.env['TEST_POSTGRES_URL'] ?? ''
    const admin = createDatabase(server)
    await admin.$executeRawUnsafe('drop database if exists bind_secrets with (force)')
    await admin.$executeRawUnsafe('create database bind_secrets')
    const url = new URL(server)
    url.pathname = '/bind_secrets'
    await migrateDatabase(url.toString())
    database = createDatabase(url.toString())
    drop = async () => {
      await database.$disconnect()
      await admin.$executeRawUnsafe('drop database bind_secrets with (force)')
      await admin.$disconnect()
    }
    await database.user.create({ data: { id: ANN, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at } })
    await database.bot.create({
      data: { id: BOT, userId: ANN, name: 'Keyed', state: 'active', version: 1, createdAt: at, updatedAt: at }
    })
    await database.botVersion.create({ data: { botId: BOT, version: 1, configuration, createdAt: at } })
  })

  afterAll(async () => {
    await drop()
  })

  it('binds each key kept before to the addresses of its bot, once, and gives the old form back on the way back', async () => {
    const cipher = new FakeCipher('current')
    await database.requestSecret.create({
      data: {
        botId: BOT,
        name: 'X_KEY',
        record: cipher.encrypt(KEY, place),
        hint: '…5678',
        keyId: 'current',
        createdAt: at,
        updatedAt: at
      }
    })
    const runner = createBotSecrets(database, cipher)

    expect(await moveStoredSecrets(database, cipher, log)).toEqual({ moved: 1, failed: 0 })
    expect(await runner.secretOf(BOT, 'X_KEY')).toEqual({ value: KEY, origins: ['https://bank.gov.ua'] })
    const bound = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: BOT, name: 'X_KEY' } }
    })
    expect(bound.origins).toEqual(['https://bank.gov.ua'])
    // A second start finds nothing, and says nothing
    lines.length = 0
    expect(await moveStoredSecrets(database, cipher, log)).toEqual({ moved: 0, failed: 0 })
    expect(lines).toEqual([])

    expect(await moveStoredSecrets(database, cipher, log, true)).toEqual({ moved: 1, failed: 0 })
    expect(await runner.secretOf(BOT, 'X_KEY')).toEqual({ value: KEY, origins: null })
    expect(JSON.stringify(lines)).not.toContain(KEY)
  })
})
