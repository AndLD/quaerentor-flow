import { FEED_STATE, LIBRARY_KIND, LIBRARY_VISIBILITY } from '@quaerentor/kernel'
import { CopiedSources } from '../../src/library/application/copied-sources.js'
import type { LibraryEntry } from '../../src/library/domain/library-entry.js'
import { MemoryLibrary } from '../support/memory-library.js'

const at = new Date('2026-12-25T10:00:00Z')
const entryOf = (id: string, address: string, visibility: LibraryEntry['visibility']): LibraryEntry => ({
  id,
  kind: LIBRARY_KIND.Feed,
  address,
  name: id,
  visibility,
  addedBy: null,
  tags: null,
  feedState: FEED_STATE.Answering,
  failedChecks: 0,
  botsUsing: 0,
  usersChosen: 0
})

describe('what a copy takes of the library (I-201)', () => {
  let repository: MemoryLibrary
  let sources: CopiedSources

  beforeEach(() => {
    repository = new MemoryLibrary()
    sources = new CopiedSources(repository)
  })

  it('finds the entry of a feed at the root of a site by its normal form, whatever its approval, and each entry once', async () => {
    const root = entryOf('root', 'https://x.example/', LIBRARY_VISIBILITY.Pending)
    repository.entries.set(root.id, root)

    const taken = await sources.entriesOf([
      { kind: LIBRARY_KIND.Feed, address: 'https://x.example', found: false },
      { kind: LIBRARY_KIND.Feed, address: 'https://www.x.example/', found: false },
      { kind: LIBRARY_KIND.Feed, address: 'https://none.example/rss', found: false },
      // An address that cannot be read is looked for as it is, and found nowhere
      { kind: LIBRARY_KIND.Feed, address: 'not an address', found: false }
    ])

    expect(taken.map(({ entry }) => entry.id)).toEqual(['root'])
  })

  it('keeps the mark "found" of each use, and puts no private entry, nor one that is gone, into a copy', async () => {
    for (const entry of [
      entryOf('open', 'https://open.example/rss', LIBRARY_VISIBILITY.Rejected),
      entryOf('closed', 'https://closed.example/rss', LIBRARY_VISIBILITY.Private)
    ]) {
      repository.entries.set(entry.id, entry)
    }
    const gone = entryOf('gone', 'https://gone.example/rss', LIBRARY_VISIBILITY.Pending)

    await sources.attach(
      'copy',
      [
        { entry: entryOf('open', 'https://open.example/rss', LIBRARY_VISIBILITY.Rejected), found: true },
        { entry: entryOf('closed', 'https://closed.example/rss', LIBRARY_VISIBILITY.Approved), found: false },
        { entry: gone, found: false }
      ],
      at
    )

    expect((await repository.usesOf('copy')).map(({ entry, found }) => [entry.id, found])).toEqual([['open', true]])
  })
})
