import { fileURLToPath } from 'node:url'
import type { Clock } from '@quaerentor/kernel'
import {
  formatMigrationReport,
  LegacyMigration,
  readLegacyExport,
  SecretsNotConfigured,
  type MigrationReport
} from '../../../src/migration/index.js'
import {
  keyOfRow,
  MIGRATION_TABLES,
  type AnyRow,
  type MigrationStore,
  type MigrationTable
} from '../../../src/migration/application/migration-rows.js'
import type { LegacyData, LegacyPost, LegacyRun } from '../../../src/migration/domain/legacy-data.js'
import { FakeCipher } from '../../support/fake-cipher.js'

const FIXTURE = fileURLToPath(new URL('../../fixtures/legacy-export', import.meta.url))
const OWNER = '00000000-0000-4000-8000-0000000000aa'
const clock: Clock = { now: () => new Date('2026-12-12T10:00:00Z') }
const base = readLegacyExport(FIXTURE, `${FIXTURE}/news-bot.env`)

/** A store of the tests: the rows by table, with the batches it was given. */
class MemoryStore implements MigrationStore {
  readonly tables = new Map<MigrationTable, Map<string, AnyRow>>()
  readonly batches: number[] = []

  existing(table: MigrationTable, keys: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = this.tables.get(table) ?? new Map<string, AnyRow>()
    return Promise.resolve(new Set(keys.filter((key) => rows.has(key))))
  }

  insert(table: MigrationTable, rows: readonly AnyRow[]): Promise<void> {
    const kept = this.tables.get(table) ?? new Map<string, AnyRow>()
    this.batches.push(rows.length)
    for (const row of rows) kept.set(keyOfRow(table, row), row)
    this.tables.set(table, kept)
    return Promise.resolve()
  }

  /** The public entries of the library that another user added, by kind and address. */
  readonly known = new Map<string, string>()

  publicEntries(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(this.known)
  }

  rows(table: MigrationTable): AnyRow[] {
    return [...(this.tables.get(table)?.values() ?? [])]
  }
}

const move = (
  store: MemoryStore,
  data: LegacyData,
  options: { apply: boolean; encrypter?: FakeCipher | null } = { apply: true }
): Promise<MigrationReport> =>
  new LegacyMigration(store, options.encrypter === undefined ? new FakeCipher() : options.encrypter, clock).run(data, {
    owner: OWNER,
    botName: 'Bot',
    apply: options.apply
  })

const run = (id: string, extra: Partial<LegacyRun> = {}): LegacyRun => ({
  id,
  startedAt: new Date('2026-12-05T07:00:00Z'),
  timeWindow: { from: new Date('2026-12-04T07:00:00Z'), to: new Date('2026-12-05T07:00:00Z') },
  trigger: 'scheduled',
  outcome: 'succeeded',
  finishedAt: new Date('2026-12-05T07:05:00Z'),
  ...extra
})

const post = (runId: string, state: LegacyPost['state'], extra: Partial<LegacyPost> = {}): LegacyPost => ({
  id: `post-${runId}`,
  runId,
  state,
  composedAt: new Date('2026-12-05T07:05:10Z'),
  messages: [],
  missed: [],
  ...extra
})

describe('the plan of the move', () => {
  it('ends each run in the state of its post, and a run with no post or a rejected one as rejected', async () => {
    const store = new MemoryStore()
    const data: LegacyData = {
      ...base,
      runs: ['composed', 'rejected', 'nopost', 'unfinished'].map((id) =>
        run(id, id === 'unfinished' ? { outcome: undefined, finishedAt: undefined } : {})
      ),
      posts: [
        post('composed', 'composed'),
        post('rejected', 'rejected'),
        post('rejected', 'rejected', { composedAt: new Date('2026-12-05T06:00:00Z') })
      ],
      newsItems: []
    }

    await move(store, data)

    const states = Object.fromEntries(
      store.rows('runs').map((row) => [(row as { id: string }).id, (row as { state: string }).state])
    )
    expect(Object.values(states).sort()).toEqual(['failed', 'not_delivered', 'rejected', 'rejected'])
    const unfinished = store.rows('runs').find((row) => (row as { state: string }).state === 'failed') as {
      stages: { search: { error: string }; publishing: { state: string } }
    }
    expect(unfinished.stages.search.error).toContain('stopped before the run ended')
    expect(unfinished.stages.publishing.state).toBe('waiting')
  })

  it('moves a manual run, an item of a part of a topic and an item of a run the store lacks', async () => {
    const store = new MemoryStore()
    const data: LegacyData = {
      ...base,
      runs: [run('manual', { trigger: 'manual' })],
      posts: [post('gone', 'published', { publishedAt: new Date('2026-12-05T07:06:00Z') })],
      newsItems: [
        {
          id: 'item',
          runId: 'lost',
          title: 'T',
          link: 'https://example.com/a',
          source: 'S',
          summary: '',
          publishedAt: new Date('2026-12-05T01:00:00Z'),
          foundBy: [],
          placement: { topicId: 'war', partId: 'front' },
          importance: 1
        }
      ]
    }

    const report = await move(store, data)

    expect(store.rows('runs')).toMatchObject([{ trigger: 'manual', state: 'rejected' }])
    expect(store.rows('items')).toMatchObject([{ partId: 'front', createdAt: new Date('2026-12-05T01:00:00Z') }])
    expect(report.notes.join(' ')).toContain('1 posts name a run that the store of 0.1.0 does not hold')
  })

  it('says in the dry run and in the move that the item limit is capped', async () => {
    const data = { ...base, environment: { ...base.environment, NEWS_LIMIT: '333' } }
    const line = 'the item limit of 0.1.0 is 333 (NEWS_LIMIT) and the bot gets 100, the most the service allows'
    const store = new MemoryStore()

    const dryRun = await move(store, data, { apply: false })
    const applied = await move(store, data)

    expect(dryRun.notes).toContain(line)
    expect(formatMigrationReport(applied)).toContain(`  - ${line}`)
    expect(store.rows('botVersions')).toMatchObject([{ configuration: { itemLimit: 100 } }])
  })

  it('says nothing of the item limit when the service allows that of 0.1.0', async () => {
    const data = { ...base, environment: { ...base.environment, NEWS_LIMIT: '100' } }

    const report = await move(new MemoryStore(), data, { apply: false })

    expect(report.notes.join(' ')).not.toContain('item limit')
  })

  it('keeps a missed channel as a failed delivery with its error cleaned, and no retention without it', async () => {
    const store = new MemoryStore()
    const channel = { network: 'telegram', address: '@owner_channel' }
    const data: LegacyData = {
      ...base,
      environment: { ...base.environment, RETENTION_ENABLED: 'false' },
      runs: [run('r')],
      newsItems: [],
      posts: [
        post('r', 'published', {
          publishedAt: new Date('2026-12-05T07:06:00Z'),
          messages: [],
          missed: [
            { channel, messageIds: ['7'], reason: 'timeout for bot123456789:AAtestPublisherTokenOfTheFixture00000' }
          ]
        })
      ]
    }

    await move(store, data)

    const [delivery] = store.rows('deliveries') as {
      state: string
      error: string
      retentionDays: null
      deliveredAt: null
    }[]
    expect(delivery).toMatchObject({ state: 'failed', retentionDays: null, deliveredAt: null })
    expect(delivery?.error).not.toContain('AAtestPublisherToken')
  })

  it('stores no secret when 0.1.0 has none', async () => {
    const store = new MemoryStore()
    const environment = { TELEGRAM_CHANNELS: '@owner_channel' }

    await move(store, { ...base, environment }, { apply: true, encrypter: null })

    expect(store.rows('botSecrets')).toEqual([])
    expect(store.rows('userApiKeys')).toEqual([])
    expect(store.rows('bots')).toMatchObject([{ state: 'active' }])
  })

  it('pauses the bot when the schedule of 0.1.0 was paused by the owner', async () => {
    const store = new MemoryStore()

    await move(store, { ...base, settings: { ...base.settings, schedulePaused: true } })

    expect(store.rows('bots')).toMatchObject([{ state: 'paused', pauseReason: 'user' }])
  })
})

describe('the move', () => {
  it('writes the rows in batches', async () => {
    const store = new MemoryStore()
    const runs = Array.from({ length: 1100 }, (_, index) => run(`run-${String(index)}`))

    const report = await move(store, { ...base, runs, posts: [], newsItems: [] })

    expect(store.batches.filter((size) => size > 500)).toEqual([])
    expect(report.tables.find(({ table }) => table === 'runs')?.written).toBe(1100)
  })

  it('refuses to apply a secret without a key pair, but not when every secret is stored already', async () => {
    const store = new MemoryStore()

    await expect(move(store, base, { apply: true, encrypter: null })).rejects.toThrow(SecretsNotConfigured)
    expect(MIGRATION_TABLES.every((table) => store.rows(table).length === 0)).toBe(true)

    await move(store, base)
    const again = await move(store, base, { apply: true, encrypter: null })

    expect(again.tables.every(({ written }) => written === 0)).toBe(true)
  })
})

describe('an outlet or a feed that another user added to the library before the move', () => {
  it('is the one the bot of the owner uses, and the outlets of one domain are one', async () => {
    const store = new MemoryStore()
    const feedId = '00000000-0000-4000-8000-0000000000f1'
    const outletId = '00000000-0000-4000-8000-0000000000f2'
    store.known.set('feed https://found.example/rss', feedId).set('outlet found.example', outletId)
    const found = base.outlets.filter(({ domain }) => domain === 'found.example')
    const city = { ...(found[0] as (typeof found)[number]), domain: 'city.found.example', keptRuns: 1 }

    await move(store, { ...base, outlets: [city, ...found], feedStates: [] })

    const outlets = store.rows('libraryEntries').filter((row) => 'feedId' in row && row.feedId !== null)
    expect(outlets).toEqual([expect.objectContaining({ id: outletId, address: 'found.example', feedId })])
    expect(store.rows('libraryUses')).toContainEqual(expect.objectContaining({ entryId: outletId, keptRuns: 4 }))
  })
})
