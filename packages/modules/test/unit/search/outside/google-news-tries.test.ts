import { jest } from '@jest/globals'
import { createTimeWindow, type FoundItems, NO_COUNTS } from '@quaerentor/kernel'
import { CountingObserver } from '../../../../src/search/application/counting-observer.js'
import type { DataRequestSpec } from '../../../../src/search/application/data-requests.js'
import { type DataRequestAnswer, DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
import { OutsideDoor } from '../../../../src/search/application/outside-door.js'
import { RunSources } from '../../../../src/search/application/run-sources.js'
import { GOOGLE_NEWS_SOURCE } from '../../../../src/search/domain/outside-limit.js'
import { SourceKind, type SourceSettings } from '../../../../src/search/domain/source-settings.js'
import { InMemoryOutsideCounts, InMemoryTurns } from '../../../../src/queue/index.js'
import { BuiltInTransport, OnlyTransport } from '../../../../src/search/infrastructure/outside/built-in-transport.js'
import { HttpSearchers } from '../../../../src/search/infrastructure/http-searchers.js'
import { noActiveOutlets } from '../../../support/search/no-outlets.js'
import { ownerConfiguration } from '../../../support/owner-configuration.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const DAY = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))
const PAGE = '<!DOCTYPE html><html><body>Before you continue to Google</body></html>'
const EMPTY_FEED = '<?xml version="1.0"?><rss version="2.0"><channel><title>news</title></channel></rss>'

/** What the site answers a search: a feed with one item of that search, or a refusal. */
type Reply =
  | { readonly status: number; readonly retryAfterMs?: number }
  | { readonly body: string; readonly contentType?: string }
  | undefined

const feedOf = (query: string): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>${query}</title><item><title>News of ${query} - Outlet</title><link>https://news.google.com/rss/articles/${encodeURIComponent(query)}</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate><source url="https://outlet.example">Outlet</source></item></channel></rss>`

/** A site that answers each request by the number of the call and the search it holds, and remembers when each came. */
class Site {
  readonly sent: { at: number; query: string; host: string }[] = []

  constructor(private readonly reply: (call: number, query: string, host: string) => Reply = () => undefined) {}

  fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    const url = new URL(spec.url)
    const query = (url.searchParams.get('q') ?? '').split(' ')[0] as string
    this.sent.push({ at: Date.now(), query, host: url.hostname })
    const reply = this.reply(this.sent.length, query, url.hostname)
    if (reply === undefined)
      return Promise.resolve({ status: 200, contentType: 'application/rss+xml', body: feedOf(query) })
    if ('body' in reply)
      return Promise.resolve({ status: 200, contentType: reply.contentType ?? 'text/html', body: reply.body })
    return Promise.reject(
      new DataRequestFailed(`${url.hostname} answered ${String(reply.status)}`, reply.status, reply.retryAfterMs)
    )
  }
}

describe('the searches of Google News at the door, with the tries of record 0015', () => {
  const [, google] = ownerConfiguration.sources.sources as SourceSettings[]
  const settings = google as SourceSettings
  let counts: InMemoryOutsideCounts

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-04T12:00:00Z') })
    counts = new InMemoryOutsideCounts()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  /** Lets the virtual time go on until the work is done. */
  const driven = async <Result>(work: Promise<Result>): Promise<Result> => {
    const state = { done: false }
    const settled = work.finally(() => {
      state.done = true
    })
    // A failure is the test's to read when the work is done, not an unhandled one on the way
    settled.catch(() => undefined)
    while (!state.done) await jest.advanceTimersByTimeAsync(250)
    return settled
  }

  const door = (site: Site, tries = 3): { door: OutsideDoor; searchers: HttpSearchers } => {
    // The refusal's errors of the site are those of the guarded request
    const sent = new OutsideDoor({
      limits: {
        limitOf: (source) =>
          Promise.resolve({
            pause: source === GOOGLE_NEWS_SOURCE ? { fromMs: 2000, toMs: 3000 } : null,
            perMinute: null,
            perHour: null,
            atOnce: null,
            tries
          })
      },
      turns: new InMemoryTurns(),
      choice: new OnlyTransport(new BuiltInTransport({ fetch: (spec) => site.fetch(spec) })),
      observer: new CountingObserver(counts)
    })
    return {
      door: sent,
      searchers: new HttpSearchers('https://api.tavily.com', { read: () => Promise.resolve('') }, sent, silent)
    }
  }

  /** A bot's run of `queries` searches of Google News, and whatever other sources it has. */
  const runOf = (
    searchers: HttpSearchers,
    queries: number,
    changes: Partial<{ url: string; others: { settings: SourceSettings; searcher: ItemSearcher }[] }> = {}
  ): { run: RunSources; searchAll: () => Promise<FoundItems[][]> } => {
    // The budget of a bot's searches a run is the bot's own: these runs make as many as a test needs
    const source = {
      ...settings,
      searchesPerRun: 100,
      ...(changes.url !== undefined && { url: changes.url })
    } as SourceSettings
    const run = new RunSources(
      [{ settings: source, searcher: searchers.searcherOf(source, null, noActiveOutlets) }, ...(changes.others ?? [])],
      queries,
      [],
      silent
    )
    return {
      run,
      searchAll: async () => {
        const answers: FoundItems[][] = []
        for (let query = 1; query <= queries; query += 1) answers.push(await run.search(`q${String(query)}`, DAY))
        return answers
      }
    }
  }

  it('gives the items of every search when the site refuses the first, the middle or one request, after the wait', async () => {
    for (const refused of [1, 3, 5]) {
      const site = new Site((call) => (call === refused ? { status: 429 } : undefined))
      const { searchers } = door(site)
      const { run, searchAll } = runOf(searchers, 5)

      const answers = await driven(searchAll())

      expect(answers.map((items) => items.length)).toEqual([1, 1, 1, 1, 1])
      expect(site.sent).toHaveLength(6)
      const refusedAt = (site.sent[refused - 1] as { at: number }).at
      const retriedAt = (site.sent[refused] as { at: number }).at
      // A wait of 30 seconds, drawn within a tenth, and the pause of 2 to 3 seconds that goes on after it
      expect(retriedAt - refusedAt).toBeGreaterThanOrEqual(27_000)
      expect(retriedAt - refusedAt).toBeLessThanOrEqual(36_500)
      expect(run.failures()).toEqual([])
      expect(run.work()).toEqual([
        expect.objectContaining({ sourceId: settings.id, leftOut: 0, refused: 1, triedAgain: 1 })
      ])
      run.settle()
    }
  })

  it('leaves out the search that a site refuses every time and goes on with the others, which end after three failed in a row', async () => {
    const site = new Site(() => ({ status: 429 }))
    const { searchers } = door(site)
    const rss: ItemSearcher = {
      search: (query) =>
        Promise.resolve([
          {
            title: query,
            link: `https://other.example/${query}`,
            source: 'other.example',
            summary: '',
            publishedAt: new Date('2026-12-04T10:00:00Z')
          }
        ])
    }
    const { run, searchAll } = runOf(searchers, 5, {
      others: [
        { settings: { id: 'rss', kind: SourceKind.Rss, enabled: true, maxCandidates: 240, feeds: [] }, searcher: rss }
      ]
    })

    const answers = await driven(searchAll())

    // The other source's items of all five searches are there
    expect(answers.map((items) => items.length)).toEqual([1, 1, 1, 1, 1])
    // Three searches of three tries each, then the source is no more asked
    expect(site.sent).toHaveLength(9)
    expect(new Set(site.sent.map(({ query }) => query))).toEqual(new Set(['q1', 'q2', 'q3']))
    expect(run.failures().map(({ sourceId }) => sourceId)).toEqual([settings.id])
    expect(run.work()).toEqual([
      expect.objectContaining({ sourceId: settings.id, leftOut: 3, refused: 9, triedAgain: 6 })
    ])
    expect(() => {
      run.settle()
    }).not.toThrow()
    expect((await counts.since(0)).get(GOOGLE_NEWS_SOURCE)).toMatchObject({
      requests: 3,
      refused: 9,
      triedAgain: 6,
      failed: 3,
      leftOut: 3
    })
  })

  it('fails the run that has no other source when its only one ends', async () => {
    const site = new Site(() => ({ status: 429 }))
    const { searchers } = door(site)
    const { run, searchAll } = runOf(searchers, 2)

    await driven(searchAll())

    // Two searches left out and none answered: the source has failed and the run with it
    expect(() => {
      run.settle()
    }).toThrow('every enabled source failed')
    expect(run.failures()).toHaveLength(1)
  })

  it('ends the source after the first search with five tries, since the run has waited ten minutes for it', async () => {
    const site = new Site(() => ({ status: 429 }))
    const { searchers } = door(site, 5)
    const { run, searchAll } = runOf(searchers, 5)

    // The only source of the run has ended, and the run's search with it
    await expect(driven(searchAll())).rejects.toThrow('every enabled source failed')

    expect(site.sent).toHaveLength(4)
    expect(run.failures()).toHaveLength(1)
    expect(run.work()).toEqual([expect.objectContaining({ leftOut: 1, waitedMs: expect.any(Number) as number })])
  })

  it('makes one try with one try: the search is left out at the first refusal, and the next is searched', async () => {
    const site = new Site((call) => (call === 1 ? { status: 429 } : undefined))
    const { searchers } = door(site, 1)
    const { run, searchAll } = runOf(searchers, 3)

    const answers = await driven(searchAll())

    expect(answers.map((items) => items.length)).toEqual([0, 1, 1])
    expect(run.work()).toEqual([expect.objectContaining({ leftOut: 1, refused: 1, triedAgain: 0 })])
    expect(run.failures()).toEqual([])
  })

  it('keeps the wait that the site names', async () => {
    const site = new Site((call) => (call === 1 ? { status: 429, retryAfterMs: 90_000 } : undefined))
    const { searchers } = door(site)
    const { searchAll } = runOf(searchers, 2)

    await driven(searchAll())

    expect((site.sent[1] as { at: number }).at - (site.sent[0] as { at: number }).at).toBe(90_000)
  })

  it('holds the requests of every bot while the source is paused, and counts the refusal of the one that met it alone', async () => {
    const site = new Site((call) => (call === 2 ? { status: 429 } : undefined))
    const { searchers } = door(site)
    const first = runOf(searchers, 4)
    const second = runOf(searchers, 4)

    await driven(Promise.all([first.searchAll(), second.searchAll()]))

    const refusedAt = (site.sent[1] as { at: number }).at
    // Nothing went out between the refusal and the end of its pause, whichever bot asked
    const during = site.sent.filter(({ at }) => at > refusedAt && at < refusedAt + 27_000)
    expect(during).toEqual([])
    // The refusal is counted for the one bot that met it, and the other waited without being refused
    const works = [...first.run.work(), ...second.run.work()]
    expect(works.map(({ refused }) => refused).sort()).toEqual([0, 1])
    expect(works.find(({ refused }) => refused === 1)).toMatchObject({ triedAgain: 1, leftOut: 0 })
    expect(works.find(({ refused }) => refused === 0)).toMatchObject({ triedAgain: 0, waitedMs: 0 })
  })

  it('lets ten bots of 45 searches started at once lose none to the wait for their turn', async () => {
    const site = new Site()
    const { searchers } = door(site)
    const bots = Array.from({ length: 10 }, () => runOf(searchers, 45))

    const all = await driven(Promise.all(bots.map(({ searchAll }) => searchAll())))

    expect(all.flat().every((items) => items.length === 1)).toBe(true)
    expect(site.sent).toHaveLength(450)
    // 450 requests 2 to 3 seconds apart take 15 to 22 minutes: past the ten minutes of a run's patience, and still none is lost
    const gaps = site.sent.slice(1).map(({ at }, index) => at - (site.sent[index] as { at: number }).at)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2000)
    expect((site.sent.at(-1) as { at: number }).at - (site.sent[0] as { at: number }).at).toBeLessThanOrEqual(
      30 * 60 * 1000
    )
    for (const { run } of bots) {
      expect(run.failures()).toEqual([])
      expect(run.work()).toEqual([
        expect.objectContaining({ searches: 45, leftOut: 0, refused: 0, triedAgain: 0, waitedMs: 0 })
      ])
    }
    expect((await counts.since(0)).get(GOOGLE_NEWS_SOURCE)).toEqual({ ...NO_COUNTS, requests: 450 })
  })

  it('reads a web page from Google News as a refusal, and from another address of a feed as a lost connection', async () => {
    const google = new Site((call) => (call === 1 ? { body: PAGE } : undefined))
    await driven(runOf(door(google).searchers, 1).searchAll())
    expect((google.sent[1] as { at: number }).at - (google.sent[0] as { at: number }).at).toBeGreaterThanOrEqual(27_000)

    const other = new Site((call) => (call === 1 ? { body: PAGE } : undefined))
    await driven(runOf(door(other).searchers, 1, { url: 'https://my-host.example/rss/search' }).searchAll())
    // A lost connection waits 2 seconds, and the pause of 2 to 3 seconds between requests is none for a host that has no limit
    expect((other.sent[1] as { at: number }).at - (other.sent[0] as { at: number }).at).toBe(2000)
  })

  it('counts a feed with no items as a true answer: not asked again, and counted', async () => {
    const { searchers } = door(
      new Site((call) => (call === 1 ? { body: EMPTY_FEED, contentType: 'application/rss+xml' } : undefined))
    )
    const { run, searchAll } = runOf(searchers, 2)

    const answers = await driven(searchAll())

    expect(answers.map((items) => items.length)).toEqual([0, 1])
    expect(run.work()).toEqual([expect.objectContaining({ searches: 2, leftOut: 0, refused: 0, triedAgain: 0 })])
    expect((await counts.since(0)).get(GOOGLE_NEWS_SOURCE)).toMatchObject({ requests: 2, empty: 1, triedAgain: 0 })
  })

  it('never holds up the requests of another source while the searches of Google News wait', async () => {
    const site = new Site((_call, _query, host) =>
      host === 'feeds.example' ? undefined : { status: 429, retryAfterMs: 60_000 }
    )
    const { door: sent, searchers } = door(site, 1)
    const waiting = Array.from({ length: 5 }, () => runOf(searchers, 1).searchAll())
    await jest.advanceTimersByTimeAsync(5000)
    const began = Date.now()

    const answer = await sent.send({
      source: 'feeds.example',
      maxWaitMs: 1000,
      spec: { method: 'GET', url: 'https://feeds.example/rss', headers: {}, feed: true }
    })

    // Five runs wait for the paused source, and a feed of another goes out at the very moment it is asked
    expect(Date.now()).toBe(began)
    expect(answer.status).toBe(200)
    await driven(Promise.all(waiting))
  })
})
