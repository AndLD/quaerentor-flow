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
  ...change
})

const sourcesOf = (uses: BotEntry[]): PublicSources => new PublicSources({ usesOf: () => Promise.resolve(uses) })

describe('the sources of a bot that its public page shows (task 25.1)', () => {
  it('are those an admin approved, and none that is private, rejected, not reviewed yet (however many bots use it) or dead', async () => {
    const sources = sourcesOf([
      { entry: entry('approved', LIBRARY_VISIBILITY.Approved), found: false, private: false },
      { entry: entry('popular', LIBRARY_VISIBILITY.Pending, { botsUsing: 3 }), found: false, private: false },
      { entry: entry('lonely', LIBRARY_VISIBILITY.Pending, { botsUsing: 1 }), found: false, private: false },
      { entry: entry('private', LIBRARY_VISIBILITY.Private), found: false, private: false },
      { entry: entry('rejected', LIBRARY_VISIBILITY.Rejected), found: false, private: false },
      {
        entry: entry('dead', LIBRARY_VISIBILITY.Approved, { feedState: FEED_STATE.Dead }),
        found: false,
        private: false
      }
    ])

    expect((await sources.of('bot')).map(({ name }) => name)).toEqual(['approved'])
  })

  it('are the ones its user chose, not the sites its runs found', async () => {
    const sources = sourcesOf([
      {
        entry: entry('chosen', LIBRARY_VISIBILITY.Approved, { kind: LIBRARY_KIND.Outlet, address: 'chosen.example' }),
        found: false,
        private: false
      },
      {
        entry: entry('found', LIBRARY_VISIBILITY.Approved, { kind: LIBRARY_KIND.Outlet, address: 'found.example' }),
        found: true,
        private: false
      }
    ])

    expect(await sources.of('bot')).toEqual([{ kind: LIBRARY_KIND.Outlet, address: 'chosen.example', name: 'chosen' }])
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
