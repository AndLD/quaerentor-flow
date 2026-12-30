import { SearchFailed } from '../../../../src/search/application/search-failed.js'
import type { ItemSearcher } from '../../../../src/search/application/item-searcher.js'
import { OutsideTally } from '../../../../src/search/application/outside-tally.js'
import { RunSources } from '../../../../src/search/application/run-sources.js'
import type { FoundItems } from '@quaerentor/kernel'
import type { TimeWindow } from '@quaerentor/kernel'
import { aFeedsSource, aSource } from '../../../support/search/builders/source.js'

const WINDOW: TimeWindow = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }

const found = (name: string): FoundItems => ({
  title: `Новина ${name}`,
  link: `https://example.com/news/${name}`,
  source: 'example.com',
  summary: `Коротко про ${name}.`,
  publishedAt: new Date('2026-12-01T09:00:00Z')
})

/** A searcher that answers each query with the names given, or fails with `failure` from the query `failsFrom` (counted from 1). */
class FakeSearcher implements ItemSearcher {
  readonly queries: string[] = []
  readonly terms: (readonly string[])[] = []
  constructor(
    private readonly names: readonly string[],
    private readonly failure?: Error,
    private readonly failsFrom = 1
  ) {}
  search(query: string, _window: TimeWindow, terms: readonly string[]): Promise<FoundItems[]> {
    this.queries.push(query)
    this.terms.push(terms)
    if (this.failure !== undefined && this.queries.length >= this.failsFrom) {
      return Promise.reject(this.failure)
    }
    return Promise.resolve(this.names.map(found))
  }
}

/** A searcher that fails every other search. */
class AlternatingSearcher implements ItemSearcher {
  private calls = 0
  search(): Promise<FoundItems[]> {
    this.calls += 1
    return this.calls % 2 === 0 ? Promise.reject(new SearchFailed('refused')) : Promise.resolve([found('a')])
  }
}

describe('the sources of the search', () => {
  const warnings: object[] = []
  const notes: object[] = []
  /** The enabled sources of a bot, as the search stage takes them, for a run of `queries` searches. */
  const sourcesWith = (
    ...sources: Parameters<typeof aSource>[]
  ): { forRun: (queries: number) => Promise<RunSources> } => ({
    forRun: (queries) =>
      Promise.resolve(
        new RunSources(
          sources.map((args) => aSource(...args)).filter(({ settings }) => settings.enabled),
          queries,
          [],
          { info: (fields) => notes.push(fields), warn: (fields) => warnings.push(fields) }
        )
      )
  })

  beforeEach(() => {
    warnings.length = 0
    notes.length = 0
  })

  describe('in a test run, which searches up to three windows', () => {
    const passes = { passes: 3, most: 9 }
    const log = { info: () => undefined, warn: () => undefined }

    it('asks a source its budget for each window, within nine searches, and never more', async () => {
      const own = new FakeSearcher(['a'])
      const large = new FakeSearcher(['b'])
      const run = new RunSources(
        [aSource(own, 'own', { searchesPerRun: 4 }), aSource(large, 'large', { searchesPerRun: 100 })],
        4,
        [],
        log,
        passes
      )

      for (let pass = 0; pass < 2; pass += 1) {
        for (let query = 0; query < 4; query += 1) await run.search('q', WINDOW)
      }

      // Nine each: a third window of four queries does not fit, so none is asked for it
      expect(run.affords(4)).toBe(false)
      expect(run.affords(1)).toBe(true)
      await run.search('q', WINDOW)
      expect([own.queries.length, large.queries.length]).toEqual([9, 9])
      await expect(run.search('q', WINDOW)).rejects.toThrow(SearchFailed)
    })

    it('searches the first window of many queries as a run does, and looks no further with them', async () => {
      const many = new FakeSearcher(['b'])
      const run = new RunSources([aSource(many, 'many', { searchesPerRun: 50 })], 12, [], log, passes)

      for (let query = 0; query < 12; query += 1) await run.search('q', WINDOW)

      expect(run.affords(12)).toBe(false)
      expect([many.queries.length, run.failures()]).toEqual([12, []])
    })

    it('leaves the feeds, which search nothing, out of the count', () => {
      const run = new RunSources([aFeedsSource(new FakeSearcher(['a']))], 10, [], log, passes)

      expect(run.affords(1000)).toBe(true)
    })
  })

  describe('in a run', () => {
    it('asks every enabled source each query and merges their answers, one candidate for a link with every source that found it', async () => {
      const tavily = new FakeSearcher(['a', 'b'])
      const rss = new FakeSearcher(['b', 'c'])
      const off = new FakeSearcher(['d'])
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss'], [off, 'off', { enabled: false }]).forRun(1)

      const candidates = await run.search('Україна: НБУ', WINDOW)

      expect(candidates.map(({ link, foundBy }) => [link.split('/').pop(), foundBy])).toEqual([
        ['a', ['tavily']],
        ['b', ['tavily', 'rss']],
        ['c', ['rss']]
      ])
      expect(off.queries).toEqual([])
      expect(run.failures()).toEqual([])
    })

    it('keeps at most its share of the cap of candidates from each source and query', async () => {
      const tavily = new FakeSearcher(['a', 'b', 'c', 'd'])
      const run = await sourcesWith([tavily, 'tavily', { maxCandidates: 5 }]).forRun(2)

      expect(await run.search('q', WINDOW)).toHaveLength(2)
      // What the cap cuts is logged (task 8.8)
      expect(notes).toEqual([{ source: 'tavily', query: 'q', cut: 2, share: 2 }])
    })

    it('leaves a search that failed out alone, goes on with the others, and ends the source only after three failed in a row', async () => {
      const tavily = new FakeSearcher(['a'], new SearchFailed('Tavily answered with status 500'), 2)
      const rss = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss']).forRun(5)

      expect(await run.search('q1', WINDOW)).toHaveLength(2)
      expect((await run.search('q2', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect((await run.search('q3', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      // The source is still asked, its searches left out alone: no failure of the source yet
      expect(run.failures()).toEqual([])
      expect((await run.search('q4', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect((await run.search('q5', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])

      expect(tavily.queries).toEqual(['q1', 'q2', 'q3', 'q4'])
      expect(run.failures()).toEqual([{ sourceId: 'tavily', reason: 'Tavily answered with status 500' }])
      expect(run.work()).toEqual([
        {
          sourceId: 'tavily',
          searches: 4,
          leftOut: 3,
          reason: 'Tavily answered with status 500',
          refused: 0,
          triedAgain: 0,
          waitedMs: 0
        }
      ])
      expect(warnings).toEqual([
        expect.objectContaining({ source: 'tavily', reason: 'Tavily answered with status 500', streak: 1 }),
        expect.objectContaining({ source: 'tavily', streak: 2 }),
        expect.objectContaining({ source: 'tavily', streak: 3 }),
        expect.objectContaining({ source: 'tavily', reason: 'Tavily answered with status 500' })
      ])
    })

    it('ends a source at the first search left out when the run has waited for it as long as it may, and counts its refusals and waits', async () => {
      const tally = new OutsideTally('google-news', 600_000)
      tally.refusal()
      tally.waits(390_000)
      expect(tally.mayWait(480_000)).toBe(false)
      const searcher = Object.assign(new FakeSearcher([], new SearchFailed('refused')), { tally })
      const run = await sourcesWith([searcher, 'tavily'], [new FakeSearcher(['b']), 'rss']).forRun(5)

      await run.search('q1', WINDOW)

      expect(run.failures()).toEqual([{ sourceId: 'tavily', reason: 'refused' }])
      expect(run.work()).toEqual([
        { sourceId: 'tavily', searches: 1, leftOut: 1, reason: 'refused', refused: 1, triedAgain: 1, waitedMs: 390_000 }
      ])
      expect(tally.leftOut).toBe(1)
      expect((await run.search('q2', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
    })

    it('counts the failed searches in a row, so that one that answers between them starts the count again', async () => {
      const searcher = new AlternatingSearcher()
      const run = await sourcesWith([searcher, 'tavily']).forRun(8)

      for (let query = 1; query <= 8; query += 1) await run.search(`q${String(query)}`, WINDOW)

      // Seven of eight failed, never three in a row
      expect(run.failures()).toEqual([])
      expect(run.work()).toEqual([expect.objectContaining({ sourceId: 'tavily', leftOut: 4 })])
    })

    it('fails a query only when every enabled source has failed, naming each', async () => {
      const run = await sourcesWith(
        [new FakeSearcher([], new SearchFailed('the quota is spent')), 'tavily'],
        [new FakeSearcher([], new Error('the feed is down')), 'rss']
      ).forRun(1)

      // The searches are left out alone; the run ends its search when it has no source that answered
      expect(await run.search('q', WINDOW)).toEqual([])
      expect(() => {
        run.settle()
      }).toThrow(new SearchFailed('every enabled source failed: tavily: the quota is spent; rss: the feed is down'))
      expect(run.failures().map(({ sourceId }) => sourceId)).toEqual(['tavily', 'rss'])
    })

    it('does not ask a source whose budget of searches is below the queries of the run', async () => {
      const tavily = new FakeSearcher(['a'])
      const rss = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily', { searchesPerRun: 2 }], [rss, 'rss']).forRun(3)

      expect((await run.search('q', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect(tavily.queries).toEqual([])
      expect(run.failures()).toEqual([
        {
          sourceId: 'tavily',
          reason:
            "the run needs 3 searches (the queries of the criteria and the fixed items' own), more than the 2 it may make a run"
        }
      ])
    })

    it('asks the outlets’ feeds, which have no budget of searches, every query of a run of any size, with its terms', async () => {
      const feeds = new FakeSearcher(['a'])
      const run = new RunSources([aFeedsSource(feeds)], 40, [], { info: () => undefined, warn: () => undefined })

      expect((await run.search('q', WINDOW, ['НБУ'])).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect(await run.search('r', WINDOW)).toHaveLength(1)
      expect(feeds.terms).toEqual([['НБУ'], []])
      expect(run.failures()).toEqual([])
    })

    it('asks only the sources a fixed item names, and fails when none of them answers (task 8.7)', async () => {
      const tavily = new FakeSearcher(['a'])
      const google = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily'], [google, 'google-news']).forRun(1)

      expect((await run.search('q', WINDOW, [], ['google-news'])).map(({ foundBy }) => foundBy)).toEqual([
        ['google-news']
      ])
      expect(tavily.queries).toEqual([])
      await expect(run.search('q', WINDOW, [], ['missing'])).rejects.toThrow(
        new SearchFailed('none of the sources missing is enabled and answering')
      )
    })

    it('fails when no source is enabled', async () => {
      const run = await sourcesWith([new FakeSearcher(['a']), 'tavily', { enabled: false }]).forRun(1)
      await expect(run.search('q', WINDOW)).rejects.toThrow(new SearchFailed('no source of the search is enabled'))
    })
  })
})
