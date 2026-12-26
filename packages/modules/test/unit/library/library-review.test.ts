import 'reflect-metadata'
import { jest } from '@jest/globals'
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import {
  ADMIN_LIBRARY_PAGE_SIZE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_STATE_FILTER,
  LIBRARY_VISIBILITY,
  type LibraryKind,
  PERMISSION
} from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { auditedOf, requiredOf } from '../../../src/access/index.js'
import { ENTRY_WRITE, type EntryWrite } from '../../../src/library/application/entry-write.js'
import { LibraryReview } from '../../../src/library/application/library-review.js'
import type {
  EntryChange,
  LibraryReviewStore,
  ReviewedEntry
} from '../../../src/library/application/library-review-store.js'
import { LibraryReviewController } from '../../../src/library/interfaces/library-review.controller.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'

const AUTHOR = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-23T10:00:00Z')

let made = 0
const entry = (address: string, extra: Partial<ReviewedEntry> = {}): ReviewedEntry => ({
  id: `00000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`,
  kind: LIBRARY_KIND.Domain,
  address,
  name: address,
  visibility: LIBRARY_VISIBILITY.Pending,
  addedBy: AUTHOR,
  tags: null,
  feedState: null,
  failedChecks: 0,
  checkedAt: null,
  bots: 0,
  usersChosen: 0,
  reviewedAt: null,
  createdAt: at,
  ...extra
})

/** The store of the review in memory: the entries the test gives, the questions asked of the page, and what the review changes. */
class MemoryReviewStore implements LibraryReviewStore {
  readonly records = new Map<string, ReviewedEntry>()
  pageAsked: unknown[] = []

  add(...records: ReviewedEntry[]): void {
    for (const record of records) this.records.set(record.id, record)
  }

  page(
    search: string,
    kind: LibraryKind | null,
    state: string,
    after: string | null,
    size: number
  ): Promise<readonly ReviewedEntry[]> {
    this.pageAsked = [search, kind, state, after, size]
    return Promise.resolve([...this.records.values()].sort((a, b) => a.address.localeCompare(b.address)).slice(0, size))
  }

  find(id: string): Promise<ReviewedEntry | null> {
    return Promise.resolve(this.records.get(id) ?? null)
  }

  /** What happens between the admin's reading of an entry and the write, as another request would do it. */
  meanwhile: ((id: string) => void) | undefined

  setVisibility(
    id: string,
    from: ReviewedEntry['visibility'],
    visibility: ReviewedEntry['visibility'],
    when: Date
  ): Promise<EntryWrite> {
    this.meanwhile?.(id)
    const known = this.records.get(id)
    if (known === undefined || known.visibility === LIBRARY_VISIBILITY.Private) return Promise.resolve(ENTRY_WRITE.Gone)
    if (known.visibility !== from) return Promise.resolve(ENTRY_WRITE.Changed)
    this.records.set(id, { ...known, visibility, reviewedAt: when })
    return Promise.resolve(ENTRY_WRITE.Written)
  }

  change(id: string, change: EntryChange): Promise<'changed' | 'taken' | 'gone'> {
    this.meanwhile?.(id)
    const known = this.records.get(id)
    if (!known || known.visibility === LIBRARY_VISIBILITY.Private) return Promise.resolve('gone')
    if (change.address?.includes('taken.example')) return Promise.resolve('taken')
    this.records.set(id, {
      ...known,
      ...(change.name !== undefined && { name: change.name }),
      ...(change.address !== undefined && { address: change.address }),
      ...(change.tags !== undefined && { tags: change.tags })
    })
    return Promise.resolve('changed')
  }
}

describe('the review of the library in the admin area', () => {
  let store: MemoryReviewStore
  let notifier: RecordingNotifier
  let review: LibraryReview
  let controller: LibraryReviewController

  beforeEach(() => {
    store = new MemoryReviewStore()
    notifier = new RecordingNotifier()
    review = new LibraryReview(store, notifier, { now: () => at })
    controller = new LibraryReviewController(review)
  })

  it('lists a page with the id of the entry after which the next begins, asking the store for one more than a page', async () => {
    store.add(
      ...Array.from({ length: ADMIN_LIBRARY_PAGE_SIZE + 1 }, (_, i) =>
        entry(`site${String(i).padStart(3, '0')}.example`)
      )
    )
    const page = await review.entries({
      search: 'site',
      kind: LIBRARY_KIND.Domain,
      state: LIBRARY_STATE_FILTER.Waiting,
      after: undefined
    })
    expect(store.pageAsked).toEqual(['site', 'domain', 'waiting', null, ADMIN_LIBRARY_PAGE_SIZE + 1])
    expect(page.entries).toHaveLength(ADMIN_LIBRARY_PAGE_SIZE)
    expect(page.next).toBe(page.entries.at(-1)?.id)
    expect((await review.entries({})).next).not.toBeUndefined()
  })

  it('shows an entry as a user added it without naming them, with its tags, and whether the library suggests it', async () => {
    const waiting = entry('a.example', {
      bots: 2,
      usersChosen: 2,
      tags: { topics: ['war'], country: null, language: 'English', content: null }
    })
    const used = entry('b.example', { bots: 3, usersChosen: 3 })
    const copied = entry('d.example', { bots: 3, usersChosen: 1 })
    const approved = entry('c.example', { visibility: LIBRARY_VISIBILITY.Approved, addedBy: null })
    store.add(waiting, used, approved, copied)
    const { entries, next } = await review.entries({})
    expect(next).toBeNull()
    expect(entries.map(({ address, byUser, suggested }) => [address, byUser, suggested])).toEqual([
      ['a.example', true, false],
      ['b.example', true, true],
      ['c.example', false, true],
      // Every bot is counted for the admin, a copy too, and the suggestion by the users who chose it (I-206)
      ['d.example', true, false]
    ])
    expect(entries[3]?.bots).toBe(3)
    expect(entries[0]?.tags).toEqual({ topics: ['war'], country: null, language: 'English', content: null })
    expect(JSON.stringify(entries)).not.toContain(AUTHOR)
  })

  it('shows what the check knows of a feed, and a dead feed as not suggested even when approved', async () => {
    const feed = entry('https://a.example/rss', {
      kind: LIBRARY_KIND.Feed,
      visibility: LIBRARY_VISIBILITY.Approved,
      feedState: FEED_STATE.Dead,
      failedChecks: 3,
      checkedAt: at
    })
    const unchecked = entry('https://b.example/rss', { kind: LIBRARY_KIND.Feed, feedState: FEED_STATE.Answering })
    store.add(feed, unchecked)
    const { entries } = await review.entries({})
    expect(entries[0]).toMatchObject({
      suggested: false,
      feed: { state: 'dead', failedChecks: 3, checkedAt: at.toISOString() }
    })
    expect(entries[1]).toMatchObject({ feed: { state: 'answering', failedChecks: 0, checkedAt: null } })
  })

  describe('the decision', () => {
    it('approves a waiting entry and tells the user who added it', async () => {
      const waiting = entry('a.example', { name: 'A news' })
      store.add(waiting)
      expect(await review.decide(waiting.id, true)).toMatchObject({
        ok: true,
        value: { visibility: 'approved', suggested: true, reviewedAt: at.toISOString() }
      })
      expect(notifier.told).toEqual([
        { userId: AUTHOR, kind: NOTIFICATION_KIND.SourceApproved, params: { source: 'A news' } }
      ])
    })

    it('rejects an entry, an approved one too, and tells the user of the change only', async () => {
      const approved = entry('a.example', { visibility: LIBRARY_VISIBILITY.Approved })
      store.add(approved)
      await review.decide(approved.id, false)
      await review.decide(approved.id, false)
      expect(store.records.get(approved.id)?.visibility).toBe(LIBRARY_VISIBILITY.Rejected)
      expect(notifier.told.map(({ kind }) => kind)).toEqual([NOTIFICATION_KIND.SourceRejected])
      await review.decide(approved.id, true)
      expect(notifier.told.map(({ kind }) => kind)).toEqual([
        NOTIFICATION_KIND.SourceRejected,
        NOTIFICATION_KIND.SourceApproved
      ])
    })

    it('tells nobody of an entry no user added, and refuses one that is not there', async () => {
      const found = entry('a.example', { addedBy: null })
      store.add(found)
      await review.decide(found.id, true)
      expect(notifier.told).toEqual([])
      expect(await review.decide('nope', true)).toEqual({ ok: false, error: 'not-found' })
    })

    it('writes nothing and tells nobody when the entry became private after it was read, and answers as for an entry that is not there', async () => {
      const waiting = entry('a.example')
      store.add(waiting)
      store.meanwhile = (id) => store.records.set(id, { ...waiting, visibility: LIBRARY_VISIBILITY.Private })
      expect(await review.decide(waiting.id, true)).toEqual({ ok: false, error: 'not-found' })
      expect(store.records.get(waiting.id)).toMatchObject({ visibility: LIBRARY_VISIBILITY.Private, reviewedAt: null })
      expect(notifier.told).toEqual([])
    })

    it('writes nothing and tells nobody when another admin decided first, with a conflict', async () => {
      const waiting = entry('a.example')
      store.add(waiting)
      store.meanwhile = (id) => store.records.set(id, { ...waiting, visibility: LIBRARY_VISIBILITY.Rejected })
      expect(await review.decide(waiting.id, true)).toEqual({ ok: false, error: 'conflict' })
      expect(store.records.get(waiting.id)?.visibility).toBe(LIBRARY_VISIBILITY.Rejected)
      expect(notifier.told).toEqual([])
    })

    it('decides, and then tells, so that a telling that fails leaves the decision standing', async () => {
      const waiting = entry('a.example')
      store.add(waiting)
      jest.spyOn(notifier, 'tell').mockRejectedValueOnce(new Error('down'))
      await expect(review.decide(waiting.id, true)).rejects.toThrow('down')
      expect(store.records.get(waiting.id)?.visibility).toBe(LIBRARY_VISIBILITY.Approved)
    })

    it('leaves an entry that is in the state alone, with no new review date', async () => {
      const approved = entry('a.example', { visibility: LIBRARY_VISIBILITY.Approved })
      store.add(approved)
      expect(await review.decide(approved.id, true)).toMatchObject({ ok: true, value: { reviewedAt: null } })
      expect(notifier.told).toEqual([])
    })
  })

  describe('the edit', () => {
    it('writes nothing of an entry that became private after it was read, and answers as for one that is not there', async () => {
      const source = entry('a.example', { name: 'Old' })
      store.add(source)
      store.meanwhile = (id) => store.records.set(id, { ...source, visibility: LIBRARY_VISIBILITY.Private })
      expect(await review.edit(source.id, { name: 'New' })).toEqual({ ok: false, error: 'not-found' })
      expect(store.records.get(source.id)).toMatchObject({ name: 'Old', visibility: LIBRARY_VISIBILITY.Private })
    })

    it('changes the name and the tags whole, and keeps the address', async () => {
      const source = entry('a.example')
      store.add(source)
      const tags = { topics: ['energy'], country: 'Ukraine', language: 'Ukrainian', content: 'news' }
      expect(await review.edit(source.id, { name: 'Energy', tags })).toMatchObject({
        ok: true,
        value: { name: 'Energy', address: 'a.example', tags }
      })
    })

    it('normalizes a new address as the library does, and keeps one that is not changed from being given as changed', async () => {
      const source = entry('a.example')
      const feed = entry('https://b.example/rss', { kind: LIBRARY_KIND.Feed, feedState: FEED_STATE.Answering })
      store.add(source, feed)
      expect(await review.edit(source.id, { address: 'https://www.New.example/path' })).toMatchObject({
        ok: true,
        value: { address: 'new.example' }
      })
      expect(await review.edit(feed.id, { address: 'https://www.B.example/rss#top' })).toMatchObject({
        ok: true,
        value: { address: 'https://b.example/rss' }
      })
    })

    it('refuses an address that cannot name the entry, one that is taken, the address of an outlet, and an entry that is not there', async () => {
      const feed = entry('https://b.example/rss', { kind: LIBRARY_KIND.Feed })
      const outlet = entry('c.example', { kind: LIBRARY_KIND.Outlet })
      store.add(feed, outlet)
      expect(await review.edit(feed.id, { address: 'http://b.example/rss' })).toEqual({
        ok: false,
        error: 'bad-address'
      })
      expect(await review.edit(feed.id, { address: 'taken.example' })).toMatchObject({ ok: false })
      expect(await review.edit(outlet.id, { address: 'd.example' })).toEqual({ ok: false, error: 'conflict' })
      expect(await review.edit(outlet.id, { name: 'The C' })).toMatchObject({ ok: true, value: { name: 'The C' } })
      expect(await review.edit('nope', { name: 'x' })).toEqual({ ok: false, error: 'not-found' })
    })
  })

  describe('the routes', () => {
    const handler = (name: keyof LibraryReviewController): object =>
      Object.getOwnPropertyDescriptor(LibraryReviewController.prototype, name)?.value as object

    it('asks for the permission of each', () => {
      expect(requiredOf(LibraryReviewController, handler('search'))).toEqual([
        PERMISSION.LibraryManage,
        PERMISSION.LibraryReview
      ])
      expect(requiredOf(LibraryReviewController, handler('decide'))).toEqual([PERMISSION.LibraryReview])
      expect(requiredOf(LibraryReviewController, handler('edit'))).toEqual([PERMISSION.LibraryManage])
    })

    it('has an audit entry for each change, which keeps the host of a new address and never the address', () => {
      const of = (name: keyof LibraryReviewController, params: Record<string, string>, body?: unknown): unknown =>
        auditedOf(handler(name))?.of({ params, body, answer: undefined, note: {} })
      expect(auditedOf(handler('decide'))?.action).toBe(AUDIT_ACTION.LibraryReview)
      expect(auditedOf(handler('edit'))?.action).toBe(AUDIT_ACTION.LibraryEntryEdit)
      expect(of('decide', { entryId: 'e' }, { approved: true })).toEqual({
        type: AUDIT_TARGET.LibraryEntry,
        id: 'e',
        change: { approved: true }
      })
      expect(of('edit', { entryId: 'e' }, { name: 'N', address: 'https://a.example/rss?key=secret' })).toEqual({
        type: AUDIT_TARGET.LibraryEntry,
        id: 'e',
        change: { name: 'N', host: 'a.example' }
      })
      expect(of('edit', { entryId: 'e' }, { address: 'https://a b' })).toMatchObject({ change: { host: null } })
      expect(of('edit', { entryId: 'e' }, { address: 'news.example/rss' })).toMatchObject({
        change: { host: 'news.example' }
      })
      expect(
        of('edit', { entryId: 'e' }, { tags: { topics: [], country: null, language: null, content: null } })
      ).toMatchObject({
        change: { tags: { topics: [] } }
      })
      expect(of('edit', { entryId: 'e' })).toEqual({ type: AUDIT_TARGET.LibraryEntry, id: 'e', change: {} })
      expect(of('decide', {})).toEqual({ type: AUDIT_TARGET.LibraryEntry, id: null, change: {} })
      expect(of('edit', {}, { name: 'N' })).toEqual({
        type: AUDIT_TARGET.LibraryEntry,
        id: null,
        change: { name: 'N' }
      })
    })

    it('answers 404 for an id that is none or an entry that is not there, 409 for a taken address and 422 for a bad one', async () => {
      const feed = entry('https://b.example/rss', { kind: LIBRARY_KIND.Feed })
      store.add(feed)
      expect(() => controller.decide('x', { approved: true })).toThrow(NotFoundException)
      await expect(controller.edit('00000000-0000-4000-8000-0000000fffff', { name: 'a' })).rejects.toBeInstanceOf(
        NotFoundException
      )
      await expect(controller.edit(feed.id, { address: 'taken.example' })).rejects.toBeInstanceOf(ConflictException)
      await expect(controller.edit(feed.id, { address: 'http://a.example/rss' })).rejects.toBeInstanceOf(
        UnprocessableEntityException
      )
      await expect(controller.search({})).resolves.toMatchObject({ entries: [{ id: feed.id }] })
    })
  })
})
