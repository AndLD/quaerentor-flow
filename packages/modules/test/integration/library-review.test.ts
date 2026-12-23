import { randomUUID } from 'node:crypto'
import {
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_STATE_FILTER,
  LIBRARY_VISIBILITY,
  type LibraryStateFilter,
  type LibraryKind
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { Library } from '../../src/library/application/library.js'
import { LibraryReview } from '../../src/library/application/library-review.js'
import { PrismaLibraryRepository } from '../../src/library/infrastructure/prisma-library-repository.js'
import { PrismaLibraryReviewStore } from '../../src/library/infrastructure/prisma-library-review-store.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

// The review of the library in the admin area (task 13.13), in the store: the entries by their state, an approval that makes a source
// suggested, and the edit of an entry with its address.

const at = new Date('2026-12-23T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'

describe('the review of the library, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaLibraryReviewStore
  let notifier: RecordingNotifier
  let review: LibraryReview
  let library: Library

  const entry = async (kind: LibraryKind, address: string, extra: Record<string, unknown> = {}): Promise<string> => {
    const id = randomUUID()
    await database.libraryEntry.create({
      data: {
        id,
        kind,
        address,
        name: address,
        visibility: LIBRARY_VISIBILITY.Pending,
        addedBy: ANN,
        createdAt: at,
        updatedAt: at,
        ...extra
      }
    })
    return id
  }

  const addresses = async (
    state: LibraryStateFilter,
    extra: { search?: string; kind?: LibraryKind } = {}
  ): Promise<string[]> =>
    (await store.page(extra.search ?? '', extra.kind ?? null, state, null, 100)).map(({ address }) => address)

  beforeAll(async () => {
    const test = await createTestDatabase('libraryreview')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaLibraryReviewStore(database)
    await createUser(database, ANN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(async () => {
    await database.libraryUse.deleteMany()
    await database.libraryEntry.deleteMany()
    notifier = new RecordingNotifier()
    review = new LibraryReview(store, notifier, { now: () => at })
    library = new Library(new PrismaLibraryRepository(database), new InMemoryJobQueue(), { now: () => at }, randomUUID)
  })

  it('lists the entries of every kind by address, the private ones left out, and keeps them by their state', async () => {
    await entry(LIBRARY_KIND.Domain, 'b.example')
    await entry(LIBRARY_KIND.Domain, 'a.example', { visibility: LIBRARY_VISIBILITY.Approved })
    await entry(LIBRARY_KIND.Outlet, 'c.example', { visibility: LIBRARY_VISIBILITY.Rejected })
    await entry(LIBRARY_KIND.Feed, 'https://d.example/rss', { feedState: FEED_STATE.Dead, failedChecks: 3 })
    await entry(LIBRARY_KIND.Domain, 'mine.example', { visibility: LIBRARY_VISIBILITY.Private })

    expect(await addresses(LIBRARY_STATE_FILTER.Any)).toEqual([
      'a.example',
      'b.example',
      'c.example',
      'https://d.example/rss'
    ])
    expect(await addresses(LIBRARY_STATE_FILTER.Waiting)).toEqual(['b.example', 'https://d.example/rss'])
    expect(await addresses(LIBRARY_STATE_FILTER.Approved)).toEqual(['a.example'])
    expect(await addresses(LIBRARY_STATE_FILTER.Rejected)).toEqual(['c.example'])
    expect(await addresses(LIBRARY_STATE_FILTER.Dead)).toEqual(['https://d.example/rss'])
    expect(await addresses(LIBRARY_STATE_FILTER.Any, { kind: LIBRARY_KIND.Outlet })).toEqual(['c.example'])
  })

  it('finds a part of an address or a name whatever its case, taking a % and a _ as characters', async () => {
    await entry(LIBRARY_KIND.Domain, 'news.example', { name: 'The Daily 100%' })
    await entry(LIBRARY_KIND.Domain, 'other.example')
    expect(await addresses(LIBRARY_STATE_FILTER.Any, { search: 'NEWS' })).toEqual(['news.example'])
    expect(await addresses(LIBRARY_STATE_FILTER.Any, { search: 'daily 100%' })).toEqual(['news.example'])
    expect(await addresses(LIBRARY_STATE_FILTER.Any, { search: '%' })).toEqual(['news.example'])
    expect(await addresses(LIBRARY_STATE_FILTER.Any, { search: '_' })).toEqual([])
  })

  it('pages by address and id, and counts the bots that use an entry', async () => {
    const first = await entry(LIBRARY_KIND.Domain, 'a.example')
    await entry(LIBRARY_KIND.Domain, 'b.example')
    await entry(LIBRARY_KIND.Domain, 'c.example')
    const [one, two] = await store.page('', null, LIBRARY_STATE_FILTER.Any, null, 2)
    expect([one?.address, two?.address]).toEqual(['a.example', 'b.example'])
    const rest = await store.page('', null, LIBRARY_STATE_FILTER.Any, two?.id ?? null, 2)
    expect(rest.map(({ address }) => address)).toEqual(['c.example'])
    expect(first).toBe(one?.id)
    expect(one?.bots).toBe(0)
  })

  it('makes a source suggested by an approval, and not suggested by a rejection, and tells the user who added it', async () => {
    const id = await entry(LIBRARY_KIND.Domain, 'news.example', { name: 'News' })
    expect((await library.suggested()).map(({ id: known }) => known)).toEqual([])

    expect(await review.decide(id, true)).toMatchObject({
      ok: true,
      value: { visibility: 'approved', suggested: true }
    })
    expect((await library.suggested()).map(({ id: known }) => known)).toEqual([id])
    expect((await database.libraryEntry.findUniqueOrThrow({ where: { id } })).reviewedAt).toEqual(at)

    await review.decide(id, false)
    expect(await library.suggested()).toEqual([])
    expect(notifier.told.map(({ userId, kind, params }) => [userId, kind, params])).toEqual([
      [ANN, NOTIFICATION_KIND.SourceApproved, { source: 'News' }],
      [ANN, NOTIFICATION_KIND.SourceRejected, { source: 'News' }]
    ])
  })

  it('does not suggest an approved feed that does not answer', async () => {
    const id = await entry(LIBRARY_KIND.Feed, 'https://a.example/rss', { feedState: FEED_STATE.Dead, failedChecks: 3 })
    await review.decide(id, true)
    expect(await library.suggested()).toEqual([])
    expect((await review.entries({ state: LIBRARY_STATE_FILTER.Dead })).entries).toMatchObject([
      { suggested: false, feed: { state: 'dead', failedChecks: 3 } }
    ])
  })

  it('finds no private entry to decide on or to edit', async () => {
    const id = await entry(LIBRARY_KIND.Domain, 'mine.example', { visibility: LIBRARY_VISIBILITY.Private })
    expect(await review.decide(id, true)).toEqual({ ok: false, error: 'not-found' })
    expect(await review.edit(id, { name: 'x' })).toEqual({ ok: false, error: 'not-found' })
    expect((await database.libraryEntry.findUniqueOrThrow({ where: { id } })).visibility).toBe(
      LIBRARY_VISIBILITY.Private
    )
  })

  it('edits the name and the tags, and a feed at a new address is a new one that has not been read', async () => {
    const id = await entry(LIBRARY_KIND.Feed, 'https://a.example/rss', {
      feedState: FEED_STATE.Dead,
      failedChecks: 3,
      checkedAt: at
    })
    const tags = { topics: ['energy'], country: 'Ukraine', language: null, content: 'news' }
    expect(await review.edit(id, { name: 'Energy', tags })).toMatchObject({ ok: true, value: { name: 'Energy', tags } })
    expect(await review.edit(id, { address: 'https://www.A.example/new#top' })).toMatchObject({
      ok: true,
      value: { address: 'https://a.example/new', feed: { state: 'answering', failedChecks: 0, checkedAt: null } }
    })
  })

  it('refuses an address another public entry of the kind has, and takes one that only a private entry has', async () => {
    const id = await entry(LIBRARY_KIND.Domain, 'a.example')
    await entry(LIBRARY_KIND.Domain, 'b.example')
    await entry(LIBRARY_KIND.Domain, 'c.example', { visibility: LIBRARY_VISIBILITY.Private })
    expect(await review.edit(id, { address: 'b.example' })).toEqual({ ok: false, error: 'conflict' })
    expect(await review.edit(id, { address: 'c.example' })).toMatchObject({ ok: true, value: { address: 'c.example' } })
    expect((await database.libraryEntry.findUniqueOrThrow({ where: { id } })).address).toBe('c.example')
  })
})
