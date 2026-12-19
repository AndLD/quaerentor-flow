import { FEED_MISSING } from '@quaerentor/kernel'
import {
  isFeedSearchDue,
  type KeptOutlet,
  mergeKeptHosts,
  type OutletFeed,
  outletsToAdd
} from '../../../src/library/domain/outlet.js'

const RULES = { minKeptRuns: 3, maxAdded: 30, neverAdd: ['ukr.net'] }

describe('the outlets of the news a bot keeps', () => {
  it('are known by their domain, the runs and topics of its hosts together', () => {
    expect(
      mergeKeptHosts([
        { host: 'www.news.example', runIds: ['r1', 'r2'], topics: ['sport'] },
        { host: 'city.news.example', runIds: ['r2', 'r3'], topics: ['economy/rates', 'sport'] }
      ])
    ).toEqual([{ domain: 'news.example', runs: 3, topics: ['economy/rates', 'sport'] }])
  })

  it('are added when enough runs kept them, the most kept first, never a known, a blocked or a never added one', () => {
    const kept = (domain: string, runs: number): KeptOutlet => ({ domain, runs, topics: [] })
    const found = outletsToAdd(
      [
        kept('b.example', 3),
        kept('a.example', 3),
        kept('most.example', 9),
        kept('few.example', 2),
        kept('known.example', 9),
        kept('blocked.example', 9),
        kept('ukr.net', 9)
      ],
      new Set(['known.example']),
      ['blocked.example'],
      RULES
    )
    expect(found.map(({ domain }) => domain)).toEqual(['most.example', 'a.example', 'b.example'])
  })
})

describe("the search of an outlet's feed", () => {
  const now = new Date('2026-12-16T10:00:00Z')
  const none: OutletFeed = { failedChecks: null, missing: null, byHand: false, searchedAt: null }
  const days = (count: number): Date => new Date(now.getTime() - count * 24 * 3_600_000)

  it.each<[string, Partial<OutletFeed>, boolean]>([
    ['was never searched', {}, true],
    ['had none a week ago', { missing: FEED_MISSING.None, searchedAt: days(7) }, true],
    ['had none yesterday', { missing: FEED_MISSING.None, searchedAt: days(1) }, false],
    ['refused a week ago', { missing: FEED_MISSING.Refused, searchedAt: days(8) }, true],
    ['had its feed taken away by an admin', { missing: FEED_MISSING.Removed }, false],
    ['has a feed that answers', { failedChecks: 0, searchedAt: days(30) }, false],
    ['has a feed that does not answer', { failedChecks: 1, searchedAt: days(30) }, true],
    ['has a silent feed chosen by hand', { failedChecks: 3, byHand: true }, false]
  ])('of one that %s', (_case, feed, due) => {
    expect(isFeedSearchDue({ ...none, ...feed }, now)).toBe(due)
  })
})
