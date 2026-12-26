import 'reflect-metadata'
import { jest } from '@jest/globals'
import { randomUUID } from 'node:crypto'
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import {
  ADMIN_OUTLETS_PAGE_SIZE,
  type BotConfiguration,
  FEED_MISSING,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_TASK,
  LIBRARY_VISIBILITY,
  libraryQueue,
  OUTLET_FEED_FILTER,
  PERMISSION,
  SOURCE_KIND
} from '@quaerentor/contracts'
import { auditedOf, requiredOf } from '../../../src/access/index.js'
import type { User } from '../../../src/accounts/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { Bots } from '../../../src/bots/index.js'
import { ENTRY_WRITE, type EntryWrite } from '../../../src/library/application/entry-write.js'
import { LibraryAdmin } from '../../../src/library/application/library-admin.js'
import type { LibraryAdminStore, OutletRecord } from '../../../src/library/application/library-admin-store.js'
import { LibraryAdminController } from '../../../src/library/interfaces/library-admin.controller.js'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../../src/queue/index.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryLibrary } from '../../support/memory-library.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { largeLimits } from '../../support/plans/no-limits.js'

const NONE = '00000000-0000-4000-8000-00000000ffff'
const OWNER = { id: '00000000-0000-4000-8000-00000000000a' } as User
const at = new Date('2026-12-23T10:00:00Z')

let made = 0
const outlet = (domain: string, extra: Partial<OutletRecord> = {}): OutletRecord => ({
  id: `00000000-0000-4000-8000-${String((made += 1)).padStart(12, '0')}`,
  domain,
  visibility: LIBRARY_VISIBILITY.Pending,
  addedBy: null,
  bots: 2,
  foundBy: 1,
  keptRuns: 5,
  topics: ['war'],
  feed: null,
  missing: null,
  searchedAt: null,
  ...extra
})

/** The store of the outlets in memory: the records the test gives, and the changes the admin makes to them. */
class MemoryOutlets implements LibraryAdminStore {
  readonly records = new Map<string, OutletRecord>()
  owner: string | null = OWNER.id
  pageAsked: unknown[] = []

  add(...records: OutletRecord[]): void {
    for (const record of records) this.records.set(record.id, record)
  }

  page(search: string, feed: string, after: string | null, size: number): Promise<readonly OutletRecord[]> {
    this.pageAsked = [search, feed, after, size]
    return Promise.resolve([...this.records.values()].sort((a, b) => a.domain.localeCompare(b.domain)).slice(0, size))
  }

  find(id: string): Promise<OutletRecord | null> {
    return Promise.resolve(this.records.get(id) ?? null)
  }

  private recordOf(id: string): OutletRecord {
    const record = this.records.get(id)
    if (record === undefined) throw new Error(`No outlet ${id}`)
    return record
  }

  /** What happens between the admin's reading of an outlet and the write, as another request would do it. */
  meanwhile: ((id: string) => void) | undefined

  setVisibility(
    id: string,
    from: OutletRecord['visibility'],
    visibility: OutletRecord['visibility']
  ): Promise<EntryWrite> {
    this.meanwhile?.(id)
    const known = this.recordOf(id)
    if (known.visibility === LIBRARY_VISIBILITY.Private) return Promise.resolve(ENTRY_WRITE.Gone)
    if (known.visibility !== from) return Promise.resolve(ENTRY_WRITE.Changed)
    this.records.set(id, { ...known, visibility })
    return Promise.resolve(ENTRY_WRITE.Written)
  }

  chooseFeed(id: string, feedId: string): Promise<boolean> {
    this.meanwhile?.(id)
    if (this.recordOf(id).visibility === LIBRARY_VISIBILITY.Private) return Promise.resolve(false)
    const feed = { id: feedId, address: 'chosen', state: FEED_STATE.Answering, checkedAt: null, byHand: true }
    this.records.set(id, { ...this.recordOf(id), feed, missing: null })
    return Promise.resolve(true)
  }

  takeFeed(id: string): Promise<boolean> {
    this.meanwhile?.(id)
    if (this.recordOf(id).visibility === LIBRARY_VISIBILITY.Private) return Promise.resolve(false)
    this.records.set(id, { ...this.recordOf(id), feed: null, missing: FEED_MISSING.Removed })
    return Promise.resolve(true)
  }

  ownerOf(): Promise<string | null> {
    return Promise.resolve(this.owner)
  }
}

const sources: BotConfiguration['sources']['sources'] = [
  { id: 'tavily', kind: SOURCE_KIND.Tavily, enabled: true, maxCandidates: 10, searchesPerRun: 2, domains: [] },
  {
    id: 'rss',
    kind: SOURCE_KIND.Rss,
    enabled: true,
    maxCandidates: 10,
    feeds: [{ domain: 'a.example', url: 'https://a.example/rss' }]
  }
]

describe('the search in the admin area', () => {
  let store: MemoryOutlets
  let library: MemoryLibrary
  let queue: InMemoryJobQueue
  let bots: Bots
  let memory: MemoryBots
  let notifier: RecordingNotifier
  let admin: LibraryAdmin
  let controller: LibraryAdminController

  beforeEach(() => {
    store = new MemoryOutlets()
    library = new MemoryLibrary()
    queue = new InMemoryJobQueue()
    memory = new MemoryBots()
    bots = new Bots(memory, new BotSchedules(queue), { now: () => at }, randomUUID, largeLimits())
    notifier = new RecordingNotifier()
    let n = 0
    admin = new LibraryAdmin(
      store,
      library,
      bots,
      queue,
      { now: () => at },
      () => `entry-${String((n += 1))}`,
      notifier
    )
    controller = new LibraryAdminController(admin)
  })

  const botOf = async (): Promise<string> => {
    const configuration = { ...ownerConfiguration, sources: { ...ownerConfiguration.sources, sources } }
    const bot = await bots.create(OWNER, { name: 'News', configuration })
    if (!bot.ok) throw new Error('no bot was made')
    return bot.value.id
  }

  describe('the outlets', () => {
    it('lists a page with the cursor of the next, as it asks the store for one more than a page', async () => {
      store.add(
        ...Array.from({ length: ADMIN_OUTLETS_PAGE_SIZE + 1 }, (_, i) =>
          outlet(`site${String(i).padStart(3, '0')}.example`)
        )
      )
      const page = await admin.outlets({ search: 'site', feed: OUTLET_FEED_FILTER.With, after: 'a' })
      expect(store.pageAsked).toEqual(['site', 'with', 'a', ADMIN_OUTLETS_PAGE_SIZE + 1])
      expect(page.outlets).toHaveLength(ADMIN_OUTLETS_PAGE_SIZE)
      expect(page.next).toBe(page.outlets.at(-1)?.domain)
    })

    it('has no next page at the end, and shows an outlet with its feed and its reason for none', async () => {
      store.add(
        outlet('a.example', {
          feed: { id: 'f', address: 'https://a.example/rss', state: FEED_STATE.Dead, checkedAt: at, byHand: true }
        }),
        outlet('b.example', { missing: FEED_MISSING.Refused, visibility: LIBRARY_VISIBILITY.Rejected })
      )
      const { outlets, next } = await admin.outlets({})
      expect(next).toBeNull()
      expect(outlets[0]).toMatchObject({
        domain: 'a.example',
        on: true,
        feed: { state: 'dead', checked: true, byHand: true }
      })
      expect(outlets[1]).toMatchObject({ domain: 'b.example', on: false, feed: null, missing: 'refused' })
    })

    it('switches an outlet off as rejected and on as pending again, and leaves one that is in the state alone', async () => {
      const site = outlet('a.example')
      store.add(site)
      expect(await admin.switchOutlet(site.id, true)).toMatchObject({ ok: true, value: { on: true } })
      expect(store.records.get(site.id)?.visibility).toBe(LIBRARY_VISIBILITY.Pending)
      expect(await admin.switchOutlet(site.id, false)).toMatchObject({ ok: true, value: { on: false } })
      expect(store.records.get(site.id)?.visibility).toBe(LIBRARY_VISIBILITY.Rejected)
      expect(await admin.switchOutlet(site.id, true)).toMatchObject({ ok: true, value: { on: true } })
      expect(store.records.get(site.id)?.visibility).toBe(LIBRARY_VISIBILITY.Pending)
    })

    it('tells the user who added an outlet when it is switched off as when the review rejects it, and tells nobody of an outlet a run found or of one switched on', async () => {
      const added = outlet('a.example', { addedBy: OWNER.id })
      const found = outlet('b.example')
      store.add(added, found)
      await admin.switchOutlet(found.id, false)
      await admin.switchOutlet(added.id, false)
      await admin.switchOutlet(added.id, false)
      await admin.switchOutlet(added.id, true)
      expect(notifier.told).toEqual([
        { userId: OWNER.id, kind: NOTIFICATION_KIND.SourceRejected, params: { source: 'a.example' } }
      ])
    })

    it('writes nothing and tells nobody of an outlet that became private after it was read, or that another admin switched first', async () => {
      const added = outlet('a.example', { addedBy: OWNER.id })
      store.add(added)
      store.meanwhile = (id) => store.records.set(id, { ...added, visibility: LIBRARY_VISIBILITY.Private })
      expect(await admin.switchOutlet(added.id, false)).toEqual({ ok: false, error: 'not-found' })
      expect(store.records.get(added.id)?.visibility).toBe(LIBRARY_VISIBILITY.Private)
      store.meanwhile = (id) => store.records.set(id, { ...added, visibility: LIBRARY_VISIBILITY.Rejected })
      store.records.set(added.id, added)
      expect(await admin.switchOutlet(added.id, false)).toEqual({ ok: false, error: 'conflict' })
      expect(notifier.told).toEqual([])
    })

    it('writes no feed of an outlet that became private after it was read', async () => {
      const site = outlet('a.example', {
        feed: { id: 'f', address: 'old', state: FEED_STATE.Answering, checkedAt: null, byHand: false }
      })
      store.add(site)
      store.meanwhile = (id) => store.records.set(id, { ...site, visibility: LIBRARY_VISIBILITY.Private })
      expect(await admin.chooseFeed(site.id, 'https://a.example/rss')).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.removeFeed(site.id)).toEqual({ ok: false, error: 'not-found' })
      expect(store.records.get(site.id)?.feed?.address).toBe('old')
    })

    it('refuses an outlet that is not there', async () => {
      expect(await admin.switchOutlet('nope', true)).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.chooseFeed('nope', 'https://a.example/rss')).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.removeFeed('nope')).toEqual({ ok: false, error: 'not-found' })
      expect(await admin.searchFeed('nope')).toEqual({ ok: false, error: 'not-found' })
    })

    it("gives an outlet the feed at an HTTPS address as the library's pending entry with no author, which an admin chose", async () => {
      const site = outlet('a.example')
      store.add(site)
      const chosen = await admin.chooseFeed(site.id, 'https://www.A.example/rss#top')
      expect(chosen).toMatchObject({ ok: true, value: { feed: { byHand: true } } })
      const [entry] = [...library.entries.values()]
      expect(entry).toMatchObject({
        kind: LIBRARY_KIND.Feed,
        address: 'https://a.example/rss',
        name: 'a.example',
        visibility: LIBRARY_VISIBILITY.Pending,
        addedBy: null
      })
    })

    it('refuses a feed that is not at an HTTPS address, and puts nothing in the library', async () => {
      const site = outlet('a.example')
      store.add(site)
      expect(await admin.chooseFeed(site.id, 'http://a.example/rss')).toEqual({ ok: false, error: 'bad-address' })
      expect(await admin.chooseFeed(site.id, 'localhost')).toEqual({ ok: false, error: 'bad-address' })
      expect(library.entries.size).toBe(0)
    })

    it('takes the feed from an outlet and says why it has none', async () => {
      const site = outlet('a.example', {
        feed: { id: 'f', address: 'https://a.example/rss', state: FEED_STATE.Answering, checkedAt: at, byHand: false }
      })
      store.add(site)
      expect(await admin.removeFeed(site.id)).toMatchObject({ ok: true, value: { feed: null, missing: 'removed' } })
    })

    it('queues the search of an outlet with no feed or a dead one, once, and refuses one whose feed answers', async () => {
      const bare = outlet('a.example')
      const dead = outlet('bb.example', {
        feed: { id: 'f', address: 'https://bb.example/rss', state: FEED_STATE.Dead, checkedAt: at, byHand: false }
      })
      const live = outlet('ccc.example', {
        feed: { id: 'g', address: 'https://ccc.example/rss', state: FEED_STATE.Answering, checkedAt: at, byHand: false }
      })
      store.add(bare, dead, live)
      const sent: unknown[] = []
      queue.send = (_queue, payload, options) => {
        sent.push([payload, options.id])
        return Promise.resolve()
      }
      expect(await admin.searchFeed(bare.id)).toEqual({ ok: true, value: true })
      expect(await admin.searchFeed(dead.id)).toEqual({ ok: true, value: true })
      expect(await admin.searchFeed(live.id)).toEqual({ ok: false, error: 'feed-answers' })
      expect(sent).toEqual([
        [{ task: LIBRARY_TASK.FindFeeds, entryId: bare.id }, `feed-search-${bare.id}`],
        [{ task: LIBRARY_TASK.FindFeeds, entryId: dead.id }, `feed-search-${dead.id}`]
      ])
      expect(libraryQueue.name).toBe('library')
    })
  })

  describe("a bot's sources", () => {
    it('lists them with their kind, whether they are on and how many feeds a source of feeds reads', async () => {
      const botId = await botOf()
      expect(await admin.sourcesOf(botId)).toEqual({
        ok: true,
        value: {
          sources: [
            { id: 'tavily', kind: 'tavily', enabled: true, feeds: 0 },
            { id: 'rss', kind: 'rss', enabled: true, feeds: 1 }
          ]
        }
      })
    })

    it("switches one off as a new version of the bot's settings, kept in its owner's name, and the others stay as they are", async () => {
      const botId = await botOf()
      const off = await admin.switchSource(botId, 'tavily', false)
      expect(off).toMatchObject({
        ok: true,
        value: {
          sources: [
            { id: 'tavily', enabled: false },
            { id: 'rss', enabled: true }
          ]
        }
      })
      const saved = await bots.read(OWNER, botId)
      expect(saved.ok && saved.value.version).toBe(2)
      // The version is marked as an admin's, who made it in the owner's name (I-202)
      expect(memory.authors.get(`${botId}/2`)).toBe('admin')
      const on = await admin.switchSource(botId, 'tavily', true)
      expect(on).toMatchObject({ ok: true, value: { sources: [{ enabled: true }, { enabled: true }] } })
    })

    it('saves no version when the source is in the state already', async () => {
      const botId = await botOf()
      await admin.switchSource(botId, 'rss', true)
      const saved = await bots.read(OWNER, botId)
      expect(saved.ok && saved.value.version).toBe(1)
    })

    it('refuses a source or a bot that is not there', async () => {
      const botId = await botOf()
      expect(await admin.switchSource(botId, 'google', false)).toEqual({ ok: false, error: 'not-found' })
      store.owner = null
      expect(await admin.sourcesOf(botId)).toEqual({ ok: false, error: 'not-found' })
      store.owner = '00000000-0000-4000-8000-0000000000bb'
      expect(await admin.sourcesOf(botId)).toEqual({ ok: false, error: 'not-found' })
    })
  })

  describe('the routes', () => {
    const handler = (name: keyof LibraryAdminController): object =>
      Object.getOwnPropertyDescriptor(LibraryAdminController.prototype, name)?.value as object

    it('name the permission each needs: what changes a bot or a feed is the library, an outlet itself is the outlets', () => {
      expect(requiredOf(LibraryAdminController, handler('sources'))).toEqual([
        PERMISSION.BotsView,
        PERMISSION.LibraryManage
      ])
      expect(requiredOf(LibraryAdminController, handler('search'))).toEqual([
        PERMISSION.LibraryManage,
        PERMISSION.OutletsManage
      ])
      expect(requiredOf(LibraryAdminController, handler('switchSource'))).toEqual([PERMISSION.LibraryManage])
      expect(requiredOf(LibraryAdminController, handler('switchOutlet'))).toEqual([PERMISSION.OutletsManage])
      for (const name of ['chooseFeed', 'removeFeed', 'searchFeed'] as const) {
        expect(requiredOf(LibraryAdminController, handler(name))).toEqual([PERMISSION.LibraryManage])
      }
    })

    it('answer 404 for an id that cannot be one, 422 for a bad address and 409 for a feed that answers', async () => {
      expect(() => controller.switchOutlet('x', { on: true })).toThrow(NotFoundException)
      expect(() => controller.sources('x')).toThrow(NotFoundException)
      const live = outlet('a.example', {
        feed: { id: 'g', address: 'https://a.example/rss', state: FEED_STATE.Answering, checkedAt: at, byHand: false }
      })
      store.add(live)
      await expect(controller.chooseFeed(live.id, { address: 'ftp://a.example' })).rejects.toBeInstanceOf(
        UnprocessableEntityException
      )
      await expect(controller.searchFeed(live.id)).rejects.toBeInstanceOf(ConflictException)
      await expect(controller.removeFeed(live.id)).resolves.toMatchObject({ missing: 'removed' })
      await expect(controller.searchFeed(live.id)).resolves.toEqual({ queued: true })
    })

    it('answer the lists and the changes as the application gives them, and 404 for an outlet or a source that is not there', async () => {
      const site = outlet('a.example')
      store.add(site)
      const botId = await botOf()
      await expect(controller.sources(botId)).resolves.toMatchObject({ sources: [{ id: 'tavily' }, { id: 'rss' }] })
      await expect(controller.switchSource(botId, 'rss', { enabled: false })).resolves.toMatchObject({
        sources: [{ enabled: true }, { enabled: false }]
      })
      await expect(controller.search({ search: 'a.' })).resolves.toMatchObject({ outlets: [{ id: site.id }] })
      await expect(controller.switchOutlet(site.id, { on: false })).resolves.toMatchObject({ on: false })
      await expect(controller.chooseFeed(site.id, { address: 'https://a.example/rss' })).resolves.toMatchObject({
        feed: { byHand: true }
      })
      await expect(controller.searchFeed(NONE)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.removeFeed(NONE)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.switchSource(botId, 'nope', { enabled: true })).rejects.toBeInstanceOf(NotFoundException)
    })

    it('leave the audit log the bot or the outlet, what was set, and of a feed its host alone', () => {
      const of = (name: keyof LibraryAdminController, params: Record<string, string>, body?: unknown): unknown =>
        auditedOf(handler(name))?.of({ params, body, answer: undefined, note: {} })
      expect(of('switchSource', { botId: 'b', sourceId: 'rss' }, { enabled: false })).toEqual({
        type: 'bot',
        id: 'b',
        change: { source: 'rss', enabled: false }
      })
      expect(of('switchOutlet', { outletId: 'o' }, { on: true })).toEqual({
        type: 'outlet',
        id: 'o',
        change: { on: true }
      })
      expect(of('removeFeed', { outletId: 'o' })).toEqual({ type: 'outlet', id: 'o', change: {} })
      expect(of('searchFeed', {})).toEqual({ type: 'outlet', id: null, change: {} })
      expect(of('switchSource', {}, { enabled: true })).toMatchObject({ type: 'bot', id: null })
      expect(of('chooseFeed', {}, { address: 'https://a.example/rss' })).toMatchObject({ id: null })
      const host = (address: string): unknown => of('chooseFeed', { outletId: 'o' }, { address })
      expect(host('https://News.example/rss?key=s3cret')).toMatchObject({ change: { host: 'news.example' } })
      expect(host('news.example/rss')).toMatchObject({ change: { host: 'news.example' } })
      expect(host('https://a b')).toMatchObject({ change: { host: null } })
    })

    it('answer 409 for a bot that was saved meanwhile or whose plan refuses it', async () => {
      const botId = await botOf()
      const updates = jest.spyOn(bots, 'update').mockResolvedValue({ ok: false, error: 'stale-version' } as never)
      await expect(controller.switchSource(botId, 'tavily', { enabled: false })).rejects.toBeInstanceOf(
        ConflictException
      )
      updates.mockRestore()
    })
  })
})
