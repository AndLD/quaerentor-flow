import { fileURLToPath } from 'node:url'
import { botConfigurationSchema } from '@quaerentor/contracts'
import { REDACTED, type Clock } from '@quaerentor/kernel'
import { apiKeyPlace } from '../../src/accounts/index.js'
import { tokenPlace } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import {
  LegacyMigration,
  PrismaMigrationStore,
  readLegacyExport,
  SecretsNotConfigured,
  type MigrationReport
} from '../../src/migration/index.js'
import { generateSecretKeyPair, HybridSecretCipher } from '../../src/secrets/index.js'
import { createTestDatabase } from './support/test-database.js'

const OWNER = '00000000-0000-4000-8000-0000000000aa'
const EXPORT = fileURLToPath(new URL('../fixtures/legacy-export', import.meta.url))
const ENVIRONMENT = `${EXPORT}/news-bot.env`
const PUBLISHER_TOKEN = '123456789:AAtestPublisherTokenOfTheFixture00000'
/** The library's rows of the fixture: the 9 feeds of the bot's list and those of 2 outlets, and the 5 outlets in use; the bot uses all but the 2. */
const ENTRIES = 16
const USES = 14
const clock: Clock = { now: () => new Date('2026-12-12T10:00:00Z') }
const keys = generateSecretKeyPair('move')
const cipher = new HybridSecretCipher(keys.publicKey, keys.privateKey)

describe('the move of 0.1.0 into the owner’s bot', () => {
  let database: Database
  let drop: () => Promise<void>
  const data = readLegacyExport(EXPORT, ENVIRONMENT)

  const move = (apply: boolean, encrypter: HybridSecretCipher | null = cipher): Promise<MigrationReport> =>
    new LegacyMigration(new PrismaMigrationStore(database), encrypter, clock).run(data, {
      owner: OWNER,
      botName: 'News digest',
      apply
    })

  const counts = async (): Promise<Record<string, number>> => ({
    users: await database.user.count(),
    bots: await database.bot.count(),
    botVersions: await database.botVersion.count(),
    botSecrets: await database.botSecret.count(),
    userApiKeys: await database.userApiKey.count(),
    runs: await database.run.count(),
    items: await database.item.count(),
    deliveries: await database.delivery.count(),
    libraryEntries: await database.libraryEntry.count(),
    libraryUses: await database.libraryUse.count()
  })

  const reportOf = (report: MigrationReport, table: string): MigrationReport['tables'][number] =>
    report.tables.find((entry) => entry.table === table) as MigrationReport['tables'][number]

  beforeAll(async () => {
    const test = await createTestDatabase('legacy_move')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('writes nothing in a dry run, and says what it would write', async () => {
    const report = await move(false, null)

    expect(report.applied).toBe(false)
    expect(Object.values(await counts()).every((count) => count === 0)).toBe(true)
    expect(
      report.tables.map(({ table, planned, present, missing, written }) => [table, planned, present, missing, written])
    ).toEqual([
      ['users', 1, 0, 1, 0],
      ['bots', 1, 0, 1, 0],
      ['botVersions', 1, 0, 1, 0],
      ['botSecrets', 1, 0, 1, 0],
      ['userApiKeys', 2, 0, 2, 0],
      ['runs', 4, 0, 4, 0],
      ['items', 3, 0, 3, 0],
      ['deliveries', 2, 0, 2, 0],
      ['libraryEntries', ENTRIES, 0, ENTRIES, 0],
      ['libraryUses', USES, 0, USES, 0]
    ])
    expect(report.left.join(' ')).not.toContain('outlets')
    expect(report.notes.join(' ')).toContain('http://plain.example/rss')
  })

  it('refuses to write a secret when no key pair of the secrets is set, and writes nothing', async () => {
    await expect(move(true, null)).rejects.toThrow(SecretsNotConfigured)

    expect(Object.values(await counts()).every((count) => count === 0)).toBe(true)
  })

  it('writes the owner, the bot, its runs, items and deliveries once', async () => {
    const report = await move(true)

    expect(report.tables.map(({ written }) => written)).toEqual([1, 1, 1, 1, 2, 4, 3, 2, ENTRIES, USES])
    expect(await counts()).toEqual({
      users: 1,
      bots: 1,
      botVersions: 1,
      botSecrets: 1,
      userApiKeys: 2,
      runs: 4,
      items: 3,
      deliveries: 2,
      libraryEntries: ENTRIES,
      libraryUses: USES
    })
    expect(report.notes.join(' ')).toContain('@gone_channel')
  })

  it('keeps the owner’s configuration, with what the admin bot switched, in the time zone of Kyiv', async () => {
    const bot = await database.bot.findFirstOrThrow({ include: { versions: true } })
    const configuration = botConfigurationSchema.parse(bot.versions[0]?.configuration)

    expect(bot).toMatchObject({ userId: OWNER, name: 'News digest', state: 'active', pauseReason: null, version: 1 })
    expect(configuration).toMatchObject({
      language: 'uk',
      timeZone: 'Europe/Kyiv',
      schedule: { times: ['08:00', '17:00'] },
      retention: { enabled: true, days: 3 },
      destinations: [{ id: 'main', channel: '@owner_channel' }]
    })
    expect(configuration.sources.sources.map(({ id, enabled }) => [id, enabled])).toEqual([
      ['tavily', true],
      ['google-news', true],
      ['rss', false]
    ])
  })

  it('puts the sites that moved with the bot into its version, as the sites of the bot, so that no run has to find them again (I-202)', async () => {
    const bot = await database.bot.findFirstOrThrow({ include: { versions: true } })
    const uses = await database.libraryUse.findMany({
      where: { botId: bot.id, entry: { kind: { in: ['outlet', 'domain'] } } },
      include: { entry: true }
    })

    expect(bot.versions[0]?.author).toBe('user')
    expect(bot.versions[0]?.sources).toHaveLength(uses.length)
    expect(uses.length).toBeGreaterThan(0)
    expect(
      (bot.versions[0]?.sources as { kind: string; address: string }[]).map(({ address }) => address).sort()
    ).toEqual(uses.map(({ entry }) => entry.address).sort())
  })

  it("moves the outlets and the feeds' states into the library, used by the bot, a switched off outlet as a blocked one", async () => {
    const bot = await database.bot.findFirstOrThrow({ include: { versions: true } })
    const uses = await database.libraryUse.findMany({
      where: { botId: bot.id, entry: { kind: 'outlet' } },
      include: { entry: { include: { feed: true } } },
      orderBy: { entry: { address: 'asc' } }
    })
    const run = await database.run.findFirstOrThrow({ orderBy: { createdAt: 'asc' } })
    const searched = new Date('2026-12-01T00:00:00.000Z')

    expect(uses.map(({ entry }) => entry.address)).toEqual([
      'byhand.example',
      'found.example',
      'plain.example',
      'pravda.com.ua',
      'refused.example'
    ])
    expect(uses[1]).toMatchObject({
      found: true,
      keptRuns: 4,
      topics: ['economy', 'war/front'],
      foundByRun: run.id,
      feedLanguage: 'uk',
      entry: {
        visibility: 'pending',
        addedBy: OWNER,
        feedSearchedAt: searched,
        feed: {
          address: 'https://found.example/rss',
          feedState: 'answering',
          failedChecks: 1,
          checkedAt: new Date('2026-12-02T07:00:00.000Z')
        }
      }
    })
    expect(uses[0]).toMatchObject({ found: false, entry: { feedByHand: true, feed: { failedChecks: 0 } } })
    // The service reads no feed over HTTP, so this outlet is searched again at once
    expect(uses[2]?.entry).toMatchObject({ feed: null, feedMissing: null, feedSearchedAt: null })
    expect(uses[4]?.entry).toMatchObject({ feed: null, feedMissing: 'refused', feedSearchedAt: searched })
    expect(await database.libraryEntry.count({ where: { address: { contains: 'plain.example/' } } })).toBe(0)
    const own = await database.libraryEntry.findFirstOrThrow({ where: { address: 'https://tsn.ua/rss/full.rss' } })
    expect(own).toMatchObject({ failedChecks: 0, checkedAt: new Date('2026-12-02T07:00:00.000Z') })
    expect(botConfigurationSchema.parse(bot.versions[0]?.configuration).sources.blocked).toContain('off.example')
  })

  it('stores the tokens and keys encrypted at their places, never as they were', async () => {
    const bot = await database.bot.findFirstOrThrow()
    const secret = await database.botSecret.findFirstOrThrow()
    const keyRows = await database.userApiKey.findMany({ orderBy: { provider: 'asc' } })

    expect(cipher.decrypt(secret.record, tokenPlace(bot.id, 'main'))).toBe(PUBLISHER_TOKEN)
    expect(secret.hint).toBe('…0000')
    expect(keyRows.map((row) => row.provider)).toEqual(['gemini', 'tavily'])
    expect(cipher.decrypt(keyRows[1]?.record ?? '', apiKeyPlace(OWNER, 'tavily'))).toBe(
      'tvly-testkeyofthefixture000000'
    )
    expect(JSON.stringify([secret, keyRows])).not.toContain(PUBLISHER_TOKEN)
  })

  it('moves the runs with their windows, so the next run starts where the last covered run ended', async () => {
    const runs = await database.run.findMany({ orderBy: { createdAt: 'asc' } })

    expect(runs.map((run) => [run.trigger, run.state, run.botVersion])).toEqual([
      ['scheduled', 'published', 1],
      ['manual', 'failed', 1],
      ['scheduled', 'published', 1],
      ['scheduled', 'failed', 1]
    ])
    expect(runs[2]?.windowTo?.toISOString()).toBe('2026-12-02T07:00:00.000Z')
    const failed = runs[1]?.stages as { search: { state: string; error: string } }
    expect(failed.search.state).toBe('failed')
    expect(failed.search.error).toContain(REDACTED)
    expect(failed.search.error).not.toContain(PUBLISHER_TOKEN)
  })

  it('moves the items by their normalized links, and the deliveries with their message ids', async () => {
    const item = await database.item.findFirstOrThrow({ where: { title: 'НБУ залишив облікову ставку' } })
    const deliveries = await database.delivery.findMany({ orderBy: { createdAt: 'asc' } })

    expect(item).toMatchObject({
      normalizedLink: 'pravda.com.ua/news/2026/12/01/1',
      foundBy: ['tavily'],
      partId: null
    })
    expect(deliveries.map(({ destinationId, chat, state }) => [destinationId, chat, state])).toEqual([
      ['main', '@owner_channel', 'deleted'],
      ['main', '@owner_channel', 'delivered']
    ])
    expect(deliveries[0]?.messages).toEqual([
      { kind: 'text', body: '', id: 101 },
      { kind: 'text', body: '', id: 102 }
    ])
    expect(deliveries[0]?.deletedAt?.toISOString()).toBe('2026-12-04T07:00:00.000Z')
  })

  it('writes nothing in a second run, a dry one or one that applies', async () => {
    const before = await counts()

    const dry = await move(false, null)
    const second = await move(true)

    expect(await counts()).toEqual(before)
    for (const report of [dry, second]) {
      expect(report.tables.every(({ missing, written }) => missing === 0 && written === 0)).toBe(true)
      expect(report.tables.map(({ planned, present }) => planned - present)).toEqual(Array(10).fill(0))
    }
  })

  it('finishes a move that stopped halfway, adding only the rows that are missing', async () => {
    await database.delivery.deleteMany()
    await database.item.deleteMany({ where: { title: 'Третій сюжет' } })

    const report = await move(true)

    expect(reportOf(report, 'deliveries').written).toBe(2)
    expect(reportOf(report, 'items').written).toBe(1)
    expect(reportOf(report, 'runs').written).toBe(0)
    expect((await counts())['deliveries']).toBe(2)
  })

  it('never changes a row that exists: a bot the owner edited since stays as it is', async () => {
    await database.bot.updateMany({ data: { name: 'Edited by the owner' } })

    await move(true)

    expect((await database.bot.findFirstOrThrow()).name).toBe('Edited by the owner')
  })
})
