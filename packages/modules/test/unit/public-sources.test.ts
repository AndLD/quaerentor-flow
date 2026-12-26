import { FEED_STATE, LIBRARY_KIND, LIBRARY_VISIBILITY, type LibraryVisibility } from '@quaerentor/kernel'
import { PublicSources } from '../../src/library/application/public-sources.js'
import type { BotEntry } from '../../src/library/application/library-repository.js'
import type { LibraryEntry } from '../../src/library/domain/library-entry.js'

const entry = (name: string, visibility: LibraryVisibility, change: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: name,
  kind: LIBRARY_KIND.Feed,
  address: `https://${name}.example/rss`,
  name,
  visibility,
  addedBy: '00000000-0000-4000-8000-00000000000a',
  tags: null,
  feedState: FEED_STATE.Answering,
  failedChecks: 0,
  botsUsing: 1,
  usersChosen: 1,
  ...change
})

const sourcesOf = (uses: BotEntry[]): PublicSources => new PublicSources({ usesOf: () => Promise.resolve(uses) })

const NO_ONE_ELSE = '00000000-0000-4000-8000-00000000000b'

describe('the sources of a bot that its public page shows (task 25.1, I-201)', () => {
  it('are all of its set but those marked private: approved, waiting for the review or rejected, whoever added the entry, a dead feed too', async () => {
    const sources = sourcesOf([
      { entry: entry('approved', LIBRARY_VISIBILITY.Approved), found: false, private: false },
      { entry: entry('popular', LIBRARY_VISIBILITY.Pending, { botsUsing: 3 }), found: false, private: false },
      {
        entry: entry('lonely', LIBRARY_VISIBILITY.Pending, { botsUsing: 1, addedBy: NO_ONE_ELSE }),
        found: false,
        private: false
      },
      { entry: entry('private', LIBRARY_VISIBILITY.Private), found: false, private: false },
      { entry: entry('rejected', LIBRARY_VISIBILITY.Rejected), found: false, private: false },
      {
        entry: entry('dead', LIBRARY_VISIBILITY.Approved, { feedState: FEED_STATE.Dead }),
        found: false,
        private: false
      }
    ])

    expect((await sources.of('bot')).map(({ address }) => new URL(address).hostname.split('.')[0])).toEqual([
      'approved',
      'popular',
      'lonely',
      'rejected',
      'dead'
    ])
  })

  it('give the approved name of an approved source, and the site of its address for each other, whose name another person typed', async () => {
    const sources = sourcesOf([
      {
        entry: entry('approved', LIBRARY_VISIBILITY.Approved, { name: 'Approved news' }),
        found: false,
        private: false
      },
      {
        entry: entry('waiting', LIBRARY_VISIBILITY.Pending, { name: 'Ann’s secret desk' }),
        found: false,
        private: false
      },
      {
        entry: entry('rejected', LIBRARY_VISIBILITY.Rejected, { name: 'Ann’s other desk' }),
        found: false,
        private: false
      },
      {
        entry: entry('waiting-site', LIBRARY_VISIBILITY.Pending, {
          kind: LIBRARY_KIND.Outlet,
          address: 'waiting.example',
          name: 'Ann’s own outlet'
        }),
        found: false,
        private: false
      }
    ])

    expect((await sources.of('bot')).map(({ name }) => name)).toEqual([
      'Approved news',
      'waiting.example',
      'rejected.example',
      'waiting.example'
    ])
  })

  it('are the ones its user chose and the sites its runs found, each told apart', async () => {
    const sources = sourcesOf([
      {
        entry: entry('chosen', LIBRARY_VISIBILITY.Approved, { kind: LIBRARY_KIND.Outlet, address: 'chosen.example' }),
        found: false,
        private: false
      },
      {
        entry: entry('found', LIBRARY_VISIBILITY.Pending, { kind: LIBRARY_KIND.Outlet, address: 'found.example' }),
        found: true,
        private: false
      },
      {
        entry: entry('hidden', LIBRARY_VISIBILITY.Pending, { kind: LIBRARY_KIND.Outlet, address: 'hidden.example' }),
        found: true,
        private: true
      }
    ])

    expect(await sources.of('bot')).toEqual([
      { kind: LIBRARY_KIND.Outlet, address: 'chosen.example', name: 'chosen', found: false },
      { kind: LIBRARY_KIND.Outlet, address: 'found.example', name: 'found.example', found: true }
    ])
  })

  it('leave out a site that the runs found on the site of a private feed, and any use of an address that another use keeps private', async () => {
    const sources = sourcesOf([
      { entry: entry('secret', LIBRARY_VISIBILITY.Private), found: false, private: false },
      {
        entry: entry('found', LIBRARY_VISIBILITY.Pending, { kind: LIBRARY_KIND.Outlet, address: 'secret.example' }),
        found: true,
        private: false
      },
      // A site that the user chose is theirs to share, though a feed of its domain is private
      {
        entry: entry('chosen', LIBRARY_VISIBILITY.Approved, { kind: LIBRARY_KIND.Outlet, address: 'secret.example' }),
        found: false,
        private: false
      },
      // The same feed twice, once shared and once private: private wins
      {
        entry: entry('twin', LIBRARY_VISIBILITY.Pending, { address: 'https://twin.example/rss' }),
        found: false,
        private: false
      },
      {
        entry: entry('twin-own', LIBRARY_VISIBILITY.Private, { address: 'https://twin.example/rss' }),
        found: false,
        private: false
      },
      // The same site twice, found and chosen, one marked
      {
        entry: entry('site-a', LIBRARY_VISIBILITY.Pending, { kind: LIBRARY_KIND.Domain, address: 'twin-site.example' }),
        found: true,
        private: false
      },
      {
        entry: entry('site-b', LIBRARY_VISIBILITY.Approved, {
          kind: LIBRARY_KIND.Outlet,
          address: 'twin-site.example'
        }),
        found: false,
        private: true
      }
    ])

    expect((await sources.of('bot')).map(({ name }) => name)).toEqual(['chosen'])
    expect(await sources.privateFeedsOf('bot')).toEqual(
      new Set(['https://secret.example/rss', 'https://twin.example/rss'])
    )
  })

  it('leave out a source that its user marked private, though an admin approved the entry (I-197)', async () => {
    const sources = sourcesOf([
      { entry: entry('shown', LIBRARY_VISIBILITY.Approved), found: false, private: false },
      { entry: entry('hidden', LIBRARY_VISIBILITY.Approved), found: false, private: true },
      {
        entry: entry('hidden-site', LIBRARY_VISIBILITY.Approved, {
          kind: LIBRARY_KIND.Outlet,
          address: 'hidden.example'
        }),
        found: false,
        private: true
      }
    ])

    expect((await sources.of('bot')).map(({ name }) => name)).toEqual(['shown'])
  })

  it('are none for a bot with none', async () => {
    expect(await sourcesOf([]).of('bot')).toEqual([])
  })
})
