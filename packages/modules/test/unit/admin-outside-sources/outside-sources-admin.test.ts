import { NO_COUNTS_SHOWN, type OutsideLimit } from '@quaerentor/contracts'
import { InMemoryFetcherStates, InMemoryOutsideCounts, InMemoryTurns } from '../../../src/queue/index.js'
import {
  OutsideLimitRefused,
  OutsideSourcesAdmin
} from '../../../src/admin-outside-sources/application/outside-sources-admin.js'
import type { LimitSettings } from '../../../src/search/application/outside-limits.js'
import { OUTSIDE_COUNTER } from '../../../src/search/application/outside-counts.js'
import {
  BING_NEWS_SOURCE,
  GOOGLE_NEWS_SOURCE,
  NO_LIMIT,
  type SourceLimit
} from '../../../src/search/domain/outside-limit.js'
import type { FetchingSnapshot } from '../../../src/search/domain/fetching-servers.js'

const NOW = Date.parse('2026-12-30T12:00:00Z')
const HOUR = 3_600_000

class Table implements LimitSettings {
  rows = new Map<string, SourceLimit>()
  all(): Promise<ReadonlyMap<string, SourceLimit>> {
    return Promise.resolve(new Map(this.rows))
  }
  set(source: string, limit: SourceLimit): Promise<void> {
    this.rows.set(source, limit)
    return Promise.resolve()
  }
  remove(source: string): Promise<boolean> {
    return Promise.resolve(this.rows.delete(source))
  }
}

const server = (name: string, publicAddress = '203.0.113.7', paused = false): FetchingSnapshot['servers'][number] => ({
  name,
  address: `http://${name}:3003`,
  publicAddress,
  sealedSecret: 'sealed',
  paused,
  checked: true,
  certificateFingerprint: null
})

const NO_DAY = { requests: 0, refused: 0, failed: 0 }

describe('the outside sources in the admin area', () => {
  let table: Table
  let counts: InMemoryOutsideCounts
  let turns: InMemoryTurns
  let states: InMemoryFetcherStates
  let snapshot: FetchingSnapshot
  let admin: OutsideSourcesAdmin

  beforeEach(() => {
    table = new Table()
    counts = new InMemoryOutsideCounts(() => NOW - HOUR)
    turns = new InMemoryTurns()
    states = new InMemoryFetcherStates(() => NOW - 5000)
    snapshot = { version: 0, servers: [], rules: {} }
    admin = new OutsideSourcesAdmin(table, { read: () => Promise.resolve(snapshot) }, counts, turns, states, {
      now: () => new Date(NOW)
    })
  })

  const hostsOf = async (): Promise<string[]> => (await admin.list()).hosts.map(({ id }) => id)

  it('lists the sources that have a name first, from the one list, with the default limit of the code and nothing counted', async () => {
    const { sources } = await admin.list()

    expect(sources.map(({ id }) => id)).toEqual([GOOGLE_NEWS_SOURCE, BING_NEWS_SOURCE])
    // Bing News (28.6) starts with the limit of Google News
    expect(sources[1]).toMatchObject({
      id: BING_NEWS_SOURCE,
      named: true,
      limit: { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } },
      changed: false
    })
    expect(sources[0]).toMatchObject({
      id: GOOGLE_NEWS_SOURCE,
      named: true,
      limit: { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } },
      changed: false,
      unlimited: false,
      day: NO_COUNTS_SHOWN,
      week: NO_COUNTS_SHOWN,
      waiting: 0,
      longestWaitMs: 0,
      pausedUntil: null,
      fetchedBy: ['main']
    })
  })

  it('lists the hosts that were asked with their counts of 24 hours and of 7 days, the ones with the most trouble first, and never a name twice', async () => {
    counts.add('quiet.example', OUTSIDE_COUNTER.Requests, 50)
    counts.add('trouble.example', OUTSIDE_COUNTER.Requests, 3)
    counts.add('trouble.example', OUTSIDE_COUNTER.Refused, 2)
    counts.add('busy.example', OUTSIDE_COUNTER.Requests, 400)
    table.rows.set('quiet.example', { ...NO_LIMIT, perMinute: 10 })
    table.rows.set('unasked.example', { ...NO_LIMIT, atOnce: 2 })

    expect(await hostsOf()).toEqual(['trouble.example', 'busy.example', 'quiet.example', 'unasked.example'])
    const { hosts } = await admin.list()
    expect(hosts[0]).toMatchObject({
      id: 'trouble.example',
      named: false,
      day: { requests: 3, refused: 2 },
      week: { requests: 3, refused: 2 }
    })
    expect(hosts.find(({ id }) => id === 'quiet.example')).toMatchObject({ changed: true, limit: { perMinute: 10 } })
  })

  it('counts the last 24 hours apart from the last 7 days', async () => {
    let at = NOW - 3 * 24 * HOUR
    counts = new InMemoryOutsideCounts(() => at)
    counts.add('old.example', OUTSIDE_COUNTER.Requests, 7)
    at = NOW - HOUR
    counts.add('old.example', OUTSIDE_COUNTER.Requests, 1)
    admin = new OutsideSourcesAdmin(table, { read: () => Promise.resolve(snapshot) }, counts, turns, states, {
      now: () => new Date(NOW)
    })

    const host = (await admin.list()).hosts.find(({ id }) => id === 'old.example')

    expect(host?.day.requests).toBe(1)
    expect(host?.week.requests).toBe(8)
  })

  it('lists no host that is not a bare name: an address with a path or a query is never shown', async () => {
    counts.add('feeds.example', OUTSIDE_COUNTER.Requests)
    counts.add('https://feeds.example/private?token=abc', OUTSIDE_COUNTER.Requests)
    counts.add('feeds.example/path', OUTSIDE_COUNTER.Requests)
    counts.add('user@feeds.example', OUTSIDE_COUNTER.Requests)
    table.rows.set('https://other.example/a?key=1', NO_LIMIT)

    expect(await hostsOf()).toEqual(['feeds.example'])
    expect(JSON.stringify(await admin.list())).not.toMatch(/token|key=|\/path|user@/)
  })

  it('cuts the hosts to a page and says how many there are', async () => {
    for (let n = 0; n < 130; n += 1) counts.add(`host-${String(n).padStart(3, '0')}.example`, OUTSIDE_COUNTER.Requests)

    const list = await admin.list()

    expect(list.hosts).toHaveLength(100)
    expect(list.hostsTotal).toBe(130)
  })

  it('shows the queue and the pause of a source, and ends the pause', async () => {
    await turns.take({
      source: GOOGLE_NEWS_SOURCE,
      key: '',
      ticket: 'a',
      addresses: ['main'],
      limit: { perMinute: 1, perHour: null, atOnce: null },
      pauseMs: 0,
      pauseCapMs: HOUR,
      now: NOW - 9000,
      holdMs: 60_000
    })
    await turns.take({
      source: GOOGLE_NEWS_SOURCE,
      key: '',
      ticket: 'b',
      addresses: ['main'],
      limit: { perMinute: 1, perHour: null, atOnce: null },
      pauseMs: 0,
      pauseCapMs: HOUR,
      now: NOW - 3000,
      holdMs: 60_000
    })
    await turns.pause({ source: GOOGLE_NEWS_SOURCE, key: '' }, 'main', NOW + 90_000)

    const [google] = (await admin.list()).sources

    expect(google).toMatchObject({ waiting: 1, longestWaitMs: 3000, pausedUntil: new Date(NOW + 90_000).toISOString() })

    const ended = await admin.endPause(GOOGLE_NEWS_SOURCE)

    expect(ended?.pausedUntil).toBeNull()
    expect(await admin.endPause(GOOGLE_NEWS_SOURCE)).toBeNull()
    expect(await turns.pausedUntil({ source: GOOGLE_NEWS_SOURCE, key: '' }, 'main', NOW)).toBe(0)
  })

  const changed: OutsideLimit = { pause: { fromMs: 500, toMs: 1500 }, perMinute: 30, perHour: 600, atOnce: 2, tries: 5 }

  it('sets a limit and the tries, which the table keeps and the answer shows', async () => {
    const row = await admin.set(GOOGLE_NEWS_SOURCE, changed)

    expect(table.rows.get(GOOGLE_NEWS_SOURCE)).toEqual(changed)
    expect(row).toMatchObject({ limit: changed, changed: true, unlimited: false })
  })

  it('switches a limit off by a limit with every part empty, which says that nothing holds the requests back, and keeps the tries', async () => {
    const row = await admin.set(GOOGLE_NEWS_SOURCE, { ...NO_LIMIT, tries: 2 })

    expect(row).toMatchObject({ unlimited: true, changed: true, limit: { pause: null, tries: 2 } })
  })

  it('refuses a pause whose start is over its end, and one that is longer than 60 seconds, with the reason, and changes nothing', async () => {
    await expect(admin.set(GOOGLE_NEWS_SOURCE, { ...changed, pause: { fromMs: 3000, toMs: 2000 } })).rejects.toEqual(
      expect.objectContaining({ problem: 'pause-order' })
    )
    await expect(admin.set(GOOGLE_NEWS_SOURCE, { ...changed, pause: { fromMs: 1000, toMs: 60_001 } })).rejects.toEqual(
      expect.objectContaining({ problem: 'pause-long' })
    )
    await expect(
      admin.set(GOOGLE_NEWS_SOURCE, { ...changed, pause: { fromMs: 0, toMs: 61_000 } })
    ).rejects.toBeInstanceOf(OutsideLimitRefused)
    expect(table.rows.size).toBe(0)
  })

  it('takes a pause of exactly 60 seconds and a fixed one', async () => {
    await admin.set(GOOGLE_NEWS_SOURCE, { ...changed, pause: { fromMs: 60_000, toMs: 60_000 } })

    expect(table.rows.get(GOOGLE_NEWS_SOURCE)?.pause).toEqual({ fromMs: 60_000, toMs: 60_000 })
  })

  it('puts the default back by taking the row away, and answers nothing for a source that had none', async () => {
    await admin.set(GOOGLE_NEWS_SOURCE, changed)

    const row = await admin.reset(GOOGLE_NEWS_SOURCE)

    expect(row).toMatchObject({ changed: false, limit: { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } } })
    expect(await admin.reset(GOOGLE_NEWS_SOURCE)).toBeNull()
  })

  it('says which servers fetch a source by the rules now, the main one first, and never a paused one or one with no rule', async () => {
    snapshot = {
      version: 3,
      servers: [server('alpha'), server('beta'), server('gamma', '203.0.113.9', true), server('delta')],
      rules: {
        main: { kind: 'except', sources: [GOOGLE_NEWS_SOURCE] },
        alpha: { kind: 'only', sources: [GOOGLE_NEWS_SOURCE] },
        beta: { kind: 'all' },
        gamma: { kind: 'all' }
      }
    }
    counts.add('feeds.example', OUTSIDE_COUNTER.Requests)

    const list = await admin.list()

    expect(list.sources[0]?.fetchedBy).toEqual(['alpha', 'beta'])
    expect(list.hosts[0]?.fetchedBy).toEqual(['main', 'beta'])
  })

  it('lists the fetching servers with their rules and whether they answer, and the main server first; no address of the network and no secret', async () => {
    snapshot = {
      version: 1,
      servers: [server('alpha'), server('beta', '203.0.113.9', true)],
      rules: { alpha: { kind: 'only', sources: [GOOGLE_NEWS_SOURCE] } }
    }
    states.record('alpha', true)
    counts.add('@alpha', OUTSIDE_COUNTER.Requests, 4)
    counts.add('@alpha', OUTSIDE_COUNTER.Refused)

    const { fetchers } = await admin.list()

    expect(fetchers).toEqual([
      {
        name: 'main',
        main: true,
        publicAddress: null,
        paused: false,
        answers: true,
        since: null,
        reads: { kind: 'all' },
        day: NO_DAY
      },
      {
        name: 'alpha',
        main: false,
        publicAddress: '203.0.113.7',
        paused: false,
        answers: true,
        since: new Date(NOW - 5000).toISOString(),
        reads: { kind: 'only', sources: [GOOGLE_NEWS_SOURCE] },
        day: { requests: 4, refused: 1, failed: 0 }
      },
      {
        name: 'beta',
        main: false,
        publicAddress: '203.0.113.9',
        paused: true,
        answers: null,
        since: null,
        reads: null,
        day: NO_DAY
      }
    ])
    // What a server did is counted under its name behind a mark, which is no host and is never listed as one
    expect((await admin.list()).hosts.map(({ id }) => id)).not.toContain('@alpha')
    expect(JSON.stringify(fetchers)).not.toMatch(/sealed|3003/)
  })

  it('shows a server that did not answer as silent since the time it first did not', async () => {
    snapshot = { version: 1, servers: [server('alpha')], rules: { alpha: { kind: 'all' } } }
    states.record('alpha', false)

    expect((await admin.list()).fetchers[1]).toMatchObject({
      answers: false,
      since: new Date(NOW - 5000).toISOString()
    })
  })
})
