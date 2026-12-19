import { SearchFailed } from '../../../../src/search/application/search-failed.js'
import type { NewsSearcher } from '../../../../src/search/application/item-searcher.js'
import { RunSources } from '../../../../src/search/application/run-sources.js'
import type { FoundNews } from '@quaerentor/kernel'
import type { TimeWindow } from '@quaerentor/kernel'
import { aFeedsSource, aSource } from '../../../support/search/builders/source.js'

const WINDOW: TimeWindow = { from: new Date('2026-12-01T05:00:00Z'), to: new Date('2026-12-02T05:00:00Z') }

const found = (name: string): FoundNews => ({
  title: `Новина ${name}`,
  link: `https://example.com/news/${name}`,
  source: 'example.com',
  summary: `Коротко про ${name}.`,
  publishedAt: new Date('2026-12-01T09:00:00Z')
})

/** A searcher that answers each query with the names given, or fails with `failure` from the query `failsFrom` (counted from 1). */
class FakeSearcher implements NewsSearcher {
  readonly queries: string[] = []
  readonly terms: (readonly string[])[] = []
  constructor(
    private readonly names: readonly string[],
    private readonly failure?: Error,
    private readonly failsFrom = 1
  ) {}
  search(query: string, _window: TimeWindow, terms: readonly string[]): Promise<FoundNews[]> {
    this.queries.push(query)
    this.terms.push(terms)
    if (this.failure !== undefined && this.queries.length >= this.failsFrom) {
      return Promise.reject(this.failure)
    }
    return Promise.resolve(this.names.map(found))
  }
}

describe('the sources of the news search', () => {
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

    it('goes on with the others when a source fails, logs it, and asks it no more in the run', async () => {
      const tavily = new FakeSearcher(['a'], new SearchFailed('Tavily answered with status 500'), 2)
      const rss = new FakeSearcher(['b'])
      const run = await sourcesWith([tavily, 'tavily'], [rss, 'rss']).forRun(3)

      expect(await run.search('q1', WINDOW)).toHaveLength(2)
      expect((await run.search('q2', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])
      expect((await run.search('q3', WINDOW)).map(({ foundBy }) => foundBy)).toEqual([['rss']])

      expect(tavily.queries).toEqual(['q1', 'q2'])
      expect(run.failures()).toEqual([{ sourceId: 'tavily', reason: 'Tavily answered with status 500' }])
      expect(warnings).toEqual([
        expect.objectContaining({ source: 'tavily', reason: 'Tavily answered with status 500' })
      ])
    })

    it('fails a query only when every enabled source has failed, naming each', async () => {
      const run = await sourcesWith(
        [new FakeSearcher([], new SearchFailed('the quota is spent')), 'tavily'],
        [new FakeSearcher([], new Error('the feed is down')), 'rss']
      ).forRun(1)

      await expect(run.search('q', WINDOW)).rejects.toThrow(
        new SearchFailed('every enabled source failed: tavily: the quota is spent; rss: the feed is down')
      )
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
      await expect(run.search('q', WINDOW)).rejects.toThrow(new SearchFailed('no source of the news is enabled'))
    })
  })
})
