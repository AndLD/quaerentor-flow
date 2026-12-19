import { FEED_MISSING, type Logger } from '@quaerentor/kernel'
import { FindFeeds } from '../../../src/library/application/find-feeds.js'
import type { OutletRepository, OutletToSearch } from '../../../src/library/application/outlet-repository.js'

const at = new Date('2026-12-16T10:00:00Z')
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
  claimed: (entryId: string) => boolean = () => true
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
  await new FindFeeds(outlets, library, finder, { now: () => at }, () => 'an-id', log).searchDue()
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

  it('says nothing when none is due', async () => {
    await search([outlet('fine.example', 0)])
    expect(told).toEqual([])
  })
})
