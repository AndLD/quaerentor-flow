import { BOT_VERSIONS_PAGE_SIZE, type BotConfiguration } from '@quaerentor/contracts'
import type { AuditRecord } from '../../src/access/application/audit-repository.js'
import { AdminBotHistory } from '../../src/admin-bots/application/admin-bot-history.js'
import { BotHistory, type BotHistoryStore, type VersionRow } from '../../src/bots/application/bot-history.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

// A source that any version of a bot kept private (I-218): private in every place of the admin's history, whether the newest version names it or not, and read
// from the stored sources alone. The user's own history is as it was.

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-26T10:00:00Z')
const URL = 'https://was-private.example/secret-section/rss.xml'
const OPEN_URL = 'https://never-private.example/news/rss.xml'
const HOST = 'was-private.example'

const withFeeds = (...urls: string[]): BotConfiguration => ({
  ...ownerConfiguration,
  sources: {
    ...ownerConfiguration.sources,
    sources: [
      ...ownerConfiguration.sources.sources,
      ...urls.map((url, index) => ({
        id: `rss-${String(index)}`,
        kind: 'rss' as const,
        enabled: true,
        maxCandidates: 10,
        feeds: [{ domain: new globalThis.URL(url).hostname, url }]
      }))
    ]
  }
})

const feed = (address: string, isPrivate: boolean): { kind: string; address: string; private: boolean } => ({
  kind: 'feed',
  address,
  private: isPrivate
})
const named = (address: string, isPrivate: boolean): ReturnType<typeof feed> & { runId: null } => ({
  ...feed(address, isPrivate),
  runId: null
})

interface Counted {
  readonly store: BotHistoryStore
  readonly configurationReads: () => number
  readonly sourceReads: () => number
}

/** A store with the given rows, that counts how many whole configurations and how many lists of sources were read from it. */
function counting(
  rows: readonly Omit<VersionRow, 'configuration'>[],
  configurations: Map<number, BotConfiguration>
): Counted {
  let configurationReads = 0
  let sourceReads = 0
  const full = (row: Omit<VersionRow, 'configuration'>): VersionRow =>
    Object.defineProperty({ ...row }, 'configuration', {
      enumerable: true,
      get: () => {
        configurationReads += 1
        return configurations.get(row.version) ?? ownerConfiguration
      }
    }) as VersionRow
  const sorted = [...rows].sort((first, second) => second.version - first.version)
  const store: BotHistoryStore = {
    hasBot: (userId, botId) => Promise.resolve(botId === BOT && (userId === null || userId === ANN)),
    versionsBelow: (_botId, below, count) =>
      Promise.resolve(
        sorted
          .filter(({ version }) => below === undefined || version < below)
          .slice(0, count)
          .map(full)
      ),
    findVersion: (_botId, version) => {
      const found = sorted.find((each) => each.version === version)
      return Promise.resolve(found === undefined ? null : full(found))
    },
    versionSourcesWithPrivate: () => {
      sourceReads += 1
      return Promise.resolve(
        rows.filter(({ sources }) => JSON.stringify(sources).includes('"private":true')).map(({ sources }) => sources)
      )
    },
    guestIds: () => Promise.resolve(new Set()),
    runsThere: () => Promise.resolve(new Set())
  }
  return { store, configurationReads: () => configurationReads, sourceReads: () => sourceReads }
}

const row = (
  version: number,
  sources: unknown[],
  sourcesChange: { added: unknown[]; removed: unknown[] } | null
): Omit<VersionRow, 'configuration'> => ({
  version,
  createdAt: at,
  author: 'user',
  changes: version === 1 ? [] : ['sources'],
  sources,
  sourcesChange
})

/** Public in 2, private in 3, still there in 4, removed in 5; and a feed that was never private from 2 on. */
function lifeOfAFeed(): Counted {
  const open = feed(OPEN_URL, false)
  return counting(
    [
      row(1, [], null),
      row(2, [feed(URL, false), open], { added: [named(URL, false), named(OPEN_URL, false)], removed: [] }),
      row(3, [feed(URL, true), open], { added: [named(URL, true)], removed: [feed(URL, false)] }),
      row(4, [feed(URL, true), open], null),
      row(5, [open], { added: [], removed: [feed(URL, true)] })
    ],
    new Map([
      [1, withFeeds()],
      [2, withFeeds(URL, OPEN_URL)],
      [3, withFeeds(URL, OPEN_URL)],
      [4, withFeeds(URL, OPEN_URL)],
      [5, withFeeds(OPEN_URL)]
    ])
  )
}

const noLog = { between: () => Promise.resolve([] as AuditRecord[]) }

describe('the history of a bot with a source that was private in some version', () => {
  it('hides its address from the admin in every version and page, the newest version not naming it any more', async () => {
    const admin = new AdminBotHistory(new BotHistory(lifeOfAFeed().store), noLog)

    const told = [await admin.page(BOT)]
    for (const version of [1, 2, 3, 4, 5]) told.push((await admin.detail(BOT, version)) as never)
    const raw = JSON.stringify(told)

    expect(raw).not.toContain(HOST)
    expect(raw).not.toContain('secret-section')
    expect((await admin.detail(BOT, 2))?.changes.flatMap(({ added }) => added)).toContainEqual({
      key: expect.any(String) as string,
      value: '',
      private: true
    })
    expect((await admin.detail(BOT, 2))?.sites.added).toContainEqual({
      kind: 'feed',
      address: '',
      private: true,
      runId: null
    })
    expect((await admin.detail(BOT, 5))?.sites.removed).toContainEqual({
      kind: 'feed',
      address: '',
      private: true,
      runId: null
    })
  })

  it('shows the admin a feed that was never private as it is', async () => {
    const admin = new AdminBotHistory(new BotHistory(lifeOfAFeed().store), noLog)

    const detail = await admin.detail(BOT, 2)

    expect(JSON.stringify(detail)).toContain('never-private.example/news/rss.xml')
    expect(detail?.sites.added.map(({ address }) => address)).toContain(OPEN_URL)
  })

  it('leaves a source that its user made public again hidden, the safe side', async () => {
    const { store } = counting(
      [
        row(1, [], null),
        row(2, [feed(URL, true)], { added: [named(URL, true)], removed: [] }),
        row(3, [feed(URL, false)], { added: [named(URL, false)], removed: [feed(URL, true)] })
      ],
      new Map([
        [1, withFeeds()],
        [2, withFeeds(URL)],
        [3, withFeeds(URL)]
      ])
    )
    const admin = new AdminBotHistory(new BotHistory(store), noLog)

    const raw = JSON.stringify([await admin.detail(BOT, 2), await admin.detail(BOT, 3)])

    expect(raw).not.toContain(HOST)
  })

  it('still shows the owner their own addresses, and marks as private only what their bot keeps private now', async () => {
    const history = new BotHistory(lifeOfAFeed().store)

    const detail = await history.detail(ANN, BOT, 2)

    expect(JSON.stringify(detail)).toContain(HOST)
    expect(detail?.sites.added).toContainEqual({ kind: 'feed', address: URL, private: false, runId: null })
  })

  it('reads no whole configuration but the two that it compares, from a bot with several hundred versions', async () => {
    const count = 400
    const rows = Array.from({ length: count }, (_, index) => {
      const version = index + 1
      return row(version, [feed(URL, version % 2 === 0)], null)
    })
    const counted = counting(rows, new Map())
    const admin = new AdminBotHistory(new BotHistory(counted.store), noLog)

    await admin.detail(BOT, 200)

    expect(counted.configurationReads()).toBe(2)
    expect(counted.sourceReads()).toBe(1)

    await admin.page(BOT)

    expect(counted.configurationReads()).toBeLessThanOrEqual(2 + 2 * BOT_VERSIONS_PAGE_SIZE)
  })
})
