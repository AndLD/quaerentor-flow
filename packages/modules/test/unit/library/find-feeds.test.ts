import { FEED_MISSING, type Logger } from '@quaerentor/kernel'
import { FindFeeds } from '../../../src/library/application/find-feeds.js'
import type { OutletRepository, OutletToSearch } from '../../../src/library/application/outlet-repository.js'

const at = new Date('2026-12-16T10:00:00Z')
const TAKING = { botsTakeSources: () => Promise.resolve(true) }
const told: object[] = []
const log: Logger = {
  debug: () => undefined,
  info: (fields) => {
    told.push(fields)
  },
  warn: () => undefined,
  error: () => undefined
}

const outlet = (domain: string, failedChecks: number | null = null): OutletToSearch => ({
  entryId: domain,
  domain,
  addedBy: null,
  language: 'uk',
  feed: { failedChecks, missing: null, byHand: false, searchedAt: null }
})

/** The search over outlets whose claims and finds the test sets, with the domains it asked and the feeds it set. */
async function search(
  wanting: OutletToSearch[],
  claimed: (entryId: string) => boolean = () => true,
  taking: { botsTakeSources: () => Promise<boolean> } = TAKING
): Promise<{ asked: string[]; set: [string, object][] }> {
  const asked: string[] = []
  const set: [string, object][] = []
  const outlets = {
    wantingFeeds: () => Promise.resolve(wanting),
    claimSearch: (entryId: string) => Promise.resolve(claimed(entryId)),
    setFeed: (entryId: string, feed: object) => {
      set.push([entryId, feed])
      return Promise.resolve()
    }
  } as unknown as OutletRepository
  const finder = {
    find: (domain: string) => {
      asked.push(domain)
      return Promise.resolve({ missing: FEED_MISSING.None })
    }
  }
  const library = { add: () => Promise.reject(new Error('no feed is found')) }
  await new FindFeeds(outlets, library, finder, { now: () => at }, () => 'an-id', log, taking).searchDue()
  return { asked, set }
}

describe('the search of the feeds that are due', () => {
  beforeEach(() => {
    told.length = 0
  })

  it('passes over an outlet that another runner searches, and leaves a silent feed where it finds none', async () => {
    const { asked, set } = await search(
      [outlet('new.example'), outlet('taken.example'), outlet('silent.example', 2), outlet('fine.example', 0)],
      (entryId) => entryId !== 'taken.example'
    )

    expect(asked).toEqual(['new.example', 'silent.example'])
    expect(set).toEqual([['new.example', { missing: 'none' }]])
    expect(told).toEqual([{ searched: 3, found: [] }])
  })

  it('searches no feed while the service has stopped the bots from taking new sources, and says nothing (28.8)', async () => {
    const { asked, set } = await search([outlet('new.example'), outlet('silent.example', 2)], () => true, {
      botsTakeSources: () => Promise.resolve(false)
    })

    expect(asked).toEqual([])
    expect(set).toEqual([])
    expect(told).toEqual([])
  })

  it('says nothing when none is due', async () => {
    await search([outlet('fine.example', 0)])
    expect(told).toEqual([])
  })
})

describe("the search of one outlet's feed that an admin asked for", () => {
  /** The search of `entry`, over a store that holds it; what it claimed, asked and set, and the feeds it added. */
  async function searchOne(
    entry: OutletToSearch | null,
    finds: { feedUrl: string } | { missing: 'none' }
  ): Promise<{ claimed: string[]; asked: string[]; set: [string, object][]; added: string[] }> {
    const claimed: string[] = []
    const asked: string[] = []
    const set: [string, object][] = []
    const added: string[] = []
    const outlets = {
      toSearch: () => Promise.resolve(entry),
      claimSearch: (entryId: string) => {
        claimed.push(entryId)
        return Promise.resolve(true)
      },
      setFeed: (entryId: string, feed: object) => {
        set.push([entryId, feed])
        return Promise.resolve()
      }
    } as unknown as OutletRepository
    const finder = {
      find: (domain: string) => {
        asked.push(domain)
        return Promise.resolve(finds)
      }
    }
    const library = {
      add: ({ address }: { address: string }) => {
        added.push(address)
        return Promise.resolve({ entry: { id: 'feed-id' } })
      }
    }
    await new FindFeeds(outlets, library as never, finder, { now: () => at }, () => 'an-id', log, TAKING).searchOne(
      entry?.entryId ?? 'x'
    )
    return { claimed, asked, set, added }
  }

  beforeEach(() => {
    told.length = 0
  })

  it('searches an outlet that has no feed, whatever its week, and gives it the feed found', async () => {
    const { claimed, asked, set, added } = await searchOne(outlet('new.example'), {
      feedUrl: 'https://new.example/rss'
    })
    expect(claimed).toEqual(['new.example'])
    expect(asked).toEqual(['new.example'])
    expect(added).toEqual(['https://new.example/rss'])
    expect(set).toEqual([['new.example', { feedId: 'feed-id' }]])
    expect(told).toEqual([{ entryId: 'new.example', domain: 'new.example', found: true }])
  })

  it('replaces a feed that is dead, and leaves the reason of an outlet that has none when nothing is found', async () => {
    expect((await searchOne(outlet('dead.example', 3), { feedUrl: 'https://dead.example/new' })).set).toEqual([
      ['dead.example', { feedId: 'feed-id' }]
    ])
    expect((await searchOne(outlet('none.example'), { missing: 'none' })).set).toEqual([
      ['none.example', { missing: 'none' }]
    ])
    expect((await searchOne(outlet('dead.example', 3), { missing: 'none' })).set).toEqual([])
  })

  it('does nothing for a feed that answers, or an outlet that is not there', async () => {
    expect((await searchOne(outlet('fine.example', 0), { feedUrl: 'https://x.example/rss' })).asked).toEqual([])
    expect((await searchOne(outlet('slow.example', 2), { feedUrl: 'https://x.example/rss' })).asked).toEqual([])
    expect((await searchOne(null, { feedUrl: 'https://x.example/rss' })).asked).toEqual([])
  })
})
