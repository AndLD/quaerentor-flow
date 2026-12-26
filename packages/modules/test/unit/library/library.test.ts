import { MemoryBotKeys } from '../../support/memory-bot-keys.js'
import { jest } from '@jest/globals'
import { keysAre } from '../../support/key-check.js'
import { FEED_STATE, type Logger } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../../src/accounts/index.js'
import type { LibraryRepository } from '../../../src/library/application/library-repository.js'
import { CheckFeeds } from '../../../src/library/application/check-feeds.js'
import type { FindFeeds } from '../../../src/library/application/find-feeds.js'
import type { FindOutlets } from '../../../src/library/application/find-outlets.js'
import { ProposeTags, type TagModels } from '../../../src/library/application/propose-tags.js'
import {
  afterCheck,
  isSuggested,
  isUsableBy,
  isVisibleTo,
  type LibraryEntry,
  normalizedAddress
} from '../../../src/library/domain/library-entry.js'
import type { DataRequests } from '../../../src/search/index.js'
import { LibraryConsumer } from '../../../src/library/interfaces/library.consumer.js'
import { InMemoryJobQueue } from '../../../src/queue/index.js'
import { libraryQueue } from '@quaerentor/contracts'
import { GuardedFeedProbe } from '../../../src/library/infrastructure/guarded-feed-probe.js'
import { LanguageModelFailed, LanguageModelUnavailable } from '../../../src/writing/index.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { MemoryKeys } from '../../support/memory-keys.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'

const ANN = 'a0000000-0000-4000-8000-00000000000a'
const BEN = 'b0000000-0000-4000-8000-00000000000b'
const at = new Date('2026-12-12T04:00:00Z')
const clock = { now: () => at }
const warnings: unknown[] = []
const log: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: (fields) => {
    warnings.push(fields)
  },
  error: () => undefined
}

const entry = (overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: 'e1',
  kind: 'feed',
  address: 'https://news.example/rss',
  name: 'News',
  visibility: 'pending',
  addedBy: ANN,
  tags: null,
  feedState: FEED_STATE.Answering,
  failedChecks: 0,
  botsUsing: 0,
  usersChosen: 0,
  ...overrides
})

describe('the visibility of an entry of the library', () => {
  it('keeps a private entry its user alone, and never suggests it', () => {
    const own = entry({ visibility: 'private', botsUsing: 10 })
    expect([isVisibleTo(own, ANN), isVisibleTo(own, BEN), isSuggested(own)]).toEqual([true, false, false])
    expect([isUsableBy(own, ANN), isUsableBy(own, BEN), isUsableBy(entry(), BEN)]).toEqual([true, false, true])
  })

  it('makes a pending entry its user at once, and suggests it to others after several bots use it', () => {
    expect([isVisibleTo(entry(), ANN), isVisibleTo(entry(), BEN), isSuggested(entry())]).toEqual([true, false, false])
    expect(isSuggested(entry({ botsUsing: 2, usersChosen: 2 }))).toBe(false)
    expect(isVisibleTo(entry({ botsUsing: 3, usersChosen: 3 }), BEN)).toBe(true)
  })

  it('counts the users who chose a pending entry, and not copies nor several bots of one user: three bots of fewer users do not suggest it (I-206)', () => {
    expect(isSuggested(entry({ botsUsing: 3, usersChosen: 1 }))).toBe(false)
    expect(isVisibleTo(entry({ botsUsing: 3, usersChosen: 1 }), BEN)).toBe(false)
    expect(isSuggested(entry({ botsUsing: 4, usersChosen: 3 }))).toBe(true)
    expect(isSuggested(entry({ botsUsing: 9, usersChosen: 2 }))).toBe(false)
  })

  it('suggests an approved entry to every bot, but not a rejected one or a dead feed', () => {
    expect(isVisibleTo(entry({ visibility: 'approved' }), BEN)).toBe(true)
    expect(isSuggested(entry({ visibility: 'rejected', botsUsing: 9, usersChosen: 9 }))).toBe(false)
    expect(isVisibleTo(entry({ visibility: 'rejected' }), ANN)).toBe(true)
    expect(isSuggested(entry({ visibility: 'approved', feedState: FEED_STATE.Dead }))).toBe(false)
  })

  it('reads an address as one form, and refuses a feed that is not HTTPS or an address it cannot read', () => {
    expect(normalizedAddress('feed', ' https://WWW.News.Example/rss#top ')).toBe('https://news.example/rss')
    expect(normalizedAddress('domain', 'www.Example.com/news')).toBe('example.com')
    expect(normalizedAddress('outlet', 'https://example.com')).toBe('example.com')
    expect(normalizedAddress('feed', 'http://news.example/rss')).toBeUndefined()
    expect(normalizedAddress('domain', 'localhost')).toBeUndefined()
    expect(normalizedAddress('domain', 'ftp://example.com')).toBeUndefined()
  })

  it('marks a feed dead after three checks in a row it missed, and answering again at its first answer', () => {
    expect(afterCheck({ failedChecks: 1 }, false)).toEqual({ feedState: 'answering', failedChecks: 2 })
    expect(afterCheck({ failedChecks: 2 }, false)).toEqual({ feedState: 'dead', failedChecks: 3 })
    expect(afterCheck({ failedChecks: 5 }, true)).toEqual({ feedState: 'answering', failedChecks: 0 })
  })
})

/** The part of the store the runner's use cases read and write, in memory. */
class MemoryLibrary implements Pick<LibraryRepository, 'get' | 'setTags' | 'feeds' | 'saveCheck'> {
  readonly entries = new Map<string, LibraryEntry>()
  constructor(...entries: LibraryEntry[]) {
    for (const one of entries) this.entries.set(one.id, one)
  }
  get(id: string): Promise<LibraryEntry | null> {
    return Promise.resolve(this.entries.get(id) ?? null)
  }
  setTags(id: string, tags: LibraryEntry['tags']): Promise<void> {
    this.entries.set(id, { ...(this.entries.get(id) as LibraryEntry), tags })
    return Promise.resolve()
  }
  feeds(): Promise<LibraryEntry[]> {
    return Promise.resolve([...this.entries.values()])
  }
  readersOf(entryId: string): Promise<{ userId: string; botId: string }[]> {
    return Promise.resolve(entryId === 'e1' ? [{ userId: 'u1', botId: 'b1' }] : [])
  }
  saveCheck(id: string, check: Pick<LibraryEntry, 'feedState' | 'failedChecks'>): Promise<void> {
    this.entries.set(id, { ...(this.entries.get(id) as LibraryEntry), ...check })
    return Promise.resolve()
  }
}

describe("the runner's work for the library", () => {
  beforeEach(() => {
    warnings.length = 0
  })

  it('marks a feed that stopped answering dead at the third check, and tells it once', async () => {
    const store = new MemoryLibrary(entry(), entry({ id: 'e2', address: 'https://ok.example/rss' }))
    const probe = { answers: (address: string) => Promise.resolve(address.includes('ok.')) }
    const notifier = new RecordingNotifier()
    const checks = new CheckFeeds(store as unknown as LibraryRepository, probe, clock, log, notifier)
    for (let check = 0; check < 4; check += 1) await checks.check()
    expect(store.entries.get('e1')).toMatchObject({ feedState: 'dead', failedChecks: 4 })
    expect(store.entries.get('e2')).toMatchObject({ feedState: 'answering', failedChecks: 0 })
    expect(warnings).toHaveLength(1)
    // The reader of the feed is told that the source stopped, once, by the site of its address (the name was typed by another user, I-206), and the admins that a source is failing
    expect(notifier.told).toEqual([
      {
        userId: 'u1',
        kind: 'source.stopped',
        params: { botId: 'b1', source: 'news.example' },
        key: expect.stringMatching(/^source\.stopped:b1:e1:\d{4}-\d\d-\d\d$/) as string
      }
    ])
    expect(notifier.raised.get('source-failing:e1')).toMatchObject({ kind: 'admin.source_failing' })
  })

  it('tells the reader who added a feed, or any reader once it is approved, the name of the feed (I-206)', async () => {
    const silent = { answers: () => Promise.resolve(false) }
    for (const own of [entry({ addedBy: 'u1', failedChecks: 2 }), entry({ visibility: 'approved', failedChecks: 2 })]) {
      const notifier = new RecordingNotifier()
      await new CheckFeeds(new MemoryLibrary(own) as unknown as LibraryRepository, silent, clock, log, notifier).check()
      expect(notifier.told).toMatchObject([{ userId: 'u1', params: { source: 'News' } }])
    }
  })

  it('ends the admins’ alarm once a feed answers again, and tells them nothing of a private one', async () => {
    const store = new MemoryLibrary(entry({ feedState: 'dead', failedChecks: 3 }))
    const notifier = new RecordingNotifier()
    const answering = { answers: () => Promise.resolve(true) }

    await new CheckFeeds(store as unknown as LibraryRepository, answering, clock, log, notifier).check()
    expect(notifier.ended).toEqual(['source-failing:e1'])

    const dying = new MemoryLibrary(entry({ visibility: 'private', failedChecks: 2 }))
    const silent = { answers: () => Promise.resolve(false) }
    await new CheckFeeds(dying as unknown as LibraryRepository, silent, clock, log, notifier).check()
    expect(notifier.told).toHaveLength(1)
    expect(notifier.raised.size).toBe(0)
  })

  it('leaves the change of a feed to the next check when its readers cannot be read', async () => {
    const store = new MemoryLibrary(entry({ failedChecks: 2 }))
    jest.spyOn(store, 'readersOf').mockRejectedValueOnce(new Error('the store is down'))
    const notifier = new RecordingNotifier()
    const silent = { answers: () => Promise.resolve(false) }
    const checks = new CheckFeeds(store as unknown as LibraryRepository, silent, clock, log, notifier)

    await expect(checks.check()).rejects.toThrow('the store is down')
    await checks.check()

    expect(notifier.told).toHaveLength(1)
  })

  it('reads a feed through the guarded requests, and takes only an answer that is a feed', async () => {
    const answer = (body: string | Error): Pick<DataRequests, 'fetch'> => ({
      fetch: () =>
        body instanceof Error ? Promise.reject(body) : Promise.resolve({ body, contentType: '', status: 200 })
    })
    expect(
      await new GuardedFeedProbe(answer('<?xml version="1.0"?><rss version="2.0">')).answers('https://a.example')
    ).toBe(true)
    expect(await new GuardedFeedProbe(answer('<html>')).answers('https://a.example')).toBe(false)
    expect(await new GuardedFeedProbe(answer(new Error('refused'))).answers('https://a.example')).toBe(false)
  })

  it("proposes an entry's tags with its user's key, and leaves them to the admins without a key or a usable answer", async () => {
    const keys = new MemoryKeys()
    await new ApiKeys(keys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(
      ANN,
      'gemini',
      'gemini-key'
    )
    const tags = { topics: ['economy'], country: 'Ukraine', language: 'Ukrainian', content: 'news' }
    const replies: unknown[] = [tags, new LanguageModelFailed('no usable answer')]
    const usedKeys: string[] = []
    const models: TagModels = {
      modelOf: (key) => {
        usedKeys.push(key)
        return {
          generateStructured: <Answer>() => {
            const reply = replies.shift()
            return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply as Answer)
          }
        }
      }
    }
    const store = new MemoryLibrary(entry(), entry({ id: 'e2' }))
    const propose = new ProposeTags(
      store as unknown as LibraryRepository,
      new UserKeys(keys, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys()),
      models,
      clock,
      log
    )
    await propose.propose('e1', ANN)
    await propose.propose('e2', ANN)
    await propose.propose('e2', BEN)
    await propose.propose('none', ANN)
    expect(store.entries.get('e1')?.tags).toEqual(tags)
    expect(store.entries.get('e2')?.tags).toBeNull()
    expect(usedKeys).toEqual(['gemini-key', 'gemini-key'])
    replies.push(new LanguageModelUnavailable('the model is down'))
    await expect(propose.propose('e2', ANN)).rejects.toBeInstanceOf(LanguageModelUnavailable)
  })
})

describe("the runner's consumer of the library's queue", () => {
  it('hands each task to its use case', async () => {
    const queue = new InMemoryJobQueue()
    const done: string[] = []
    const consumer = new LibraryConsumer(
      queue,
      {
        check: () => {
          done.push('check')
          return Promise.resolve()
        }
      } as unknown as CheckFeeds,
      {
        propose: (entryId: string) => {
          done.push(`tags of ${entryId}`)
          return Promise.resolve()
        }
      } as unknown as ProposeTags,
      {
        update: (runId: string) => {
          done.push(`outlets of ${runId}`)
          return Promise.resolve()
        }
      } as unknown as FindOutlets,
      {
        searchDue: () => {
          done.push('feeds')
          return Promise.resolve()
        },
        searchOne: (entryId: string) => {
          done.push(`feed of ${entryId}`)
          return Promise.resolve()
        }
      } as unknown as FindFeeds
    )
    await consumer.onApplicationBootstrap()
    await queue.send(libraryQueue, { task: 'check-feeds' }, { id: 'c' })
    await queue.send(libraryQueue, { task: 'propose-tags', entryId: BEN, userId: ANN }, { id: 't' })
    await queue.send(libraryQueue, { task: 'find-outlets', runId: BEN }, { id: 'o' })
    await queue.send(libraryQueue, { task: 'find-feeds' }, { id: 'f' })
    await queue.send(libraryQueue, { task: 'find-feeds', entryId: BEN }, { id: 'g' })
    await queue.runPending()
    expect(done).toEqual(['check', `tags of ${BEN}`, `outlets of ${BEN}`, 'feeds', `feed of ${BEN}`])
  })
})
