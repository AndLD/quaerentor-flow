import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import type { TransportChoice } from '../../../../src/search/application/outside-transport.js'
import { OutsideDoor, OutsideNoTurn } from '../../../../src/search/application/outside-door.js'
import { SourceLimits } from '../../../../src/search/application/outside-limits.js'
import {
  type DataRequestAnswer,
  DataRequestFailed,
  DataRequestRefused
} from '../../../../src/search/application/guarded-fetcher.js'
import { DataRequests } from '../../../../src/search/application/data-requests.js'
import { HtmlPageReader } from '../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import {
  createOutsideDoor,
  createTransportChoice
} from '../../../../src/search/infrastructure/outside/create-outside-door.js'
import { PrismaFetchingServers } from '../../../../src/search/infrastructure/outside/prisma-fetching-servers.js'
import { PrismaSourceLimits } from '../../../../src/search/infrastructure/outside/prisma-source-limits.js'
import { fetcherSecretPlace } from '../../../../src/search/domain/fetching-servers.js'
import type { ReadsRule } from '../../../../src/search/domain/fetching-servers.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'
import { type Grant, GrantingTurns } from '../../../support/search/granting-turns.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { createTestDatabase } from '../../support/test-database.js'
import { RecordingGuard, requestsOver, silent, TestFetcher } from '../../../support/search/fetcher-fixture.js'

const NEVER: ReadsRule = { kind: 'only', sources: [] }
const ALL: ReadsRule = { kind: 'all' }
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits until a state that the test needs is there, asking again every few milliseconds; a state that does not come ends the test at its own time limit. */
async function until(reached: () => boolean): Promise<void> {
  while (!reached()) await wait(5)
}

const reached = (fetcher: { guard: RecordingGuard }, path: string): boolean =>
  fetcher.guard.steps.some(({ url }) => new URL(url).pathname === `/${path}`)

/** A gate that holds a request of a guard until the test opens it. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

/** A feed whose one item says where it was read, as a feed that is asked as a feed must be one. */
const feedFrom = (name: string): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>from ${name}</title><item><title>from ${name}</title></item></channel></rss>`

const answered = (guard: RecordingGuard): Promise<DataRequestAnswer> =>
  Promise.resolve({ status: 200, contentType: 'text/xml', body: `from ${guard.name}` })

describe('the reads with a fetching server, or two, besides the main server', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaFetchingServers
  const cipher = new FakeCipher()
  let main: RecordingGuard
  let door: OutsideDoor
  let choice: TransportChoice
  const started: TestFetcher[] = []
  /** The turns that were granted, with the moment each was asked for (the door's clock): what a pause between two requests is kept from. */
  let granted: Grant[] = []
  let turns: GrantingTurns

  const requestsOfMain = (): DataRequests =>
    new DataRequests(main, { anyBlocked: () => Promise.resolve(false) }, new HtmlPageReader(), silent, {
      record: () => Promise.resolve()
    })

  /** A fetching server that the list holds, whose secret is sealed for its place. */
  const register = async (
    name: string,
    publicAddress = name,
    configure?: (fetcher: TestFetcher) => void
  ): Promise<TestFetcher> => {
    const fetcher = new TestFetcher(name)
    configure?.(fetcher)
    await fetcher.start()
    started.push(fetcher)
    await store.add(
      {
        name,
        address: fetcher.address,
        publicAddress,
        sealedSecret: cipher.encrypt(fetcher.secret, fetcherSecretPlace(name))
      },
      true
    )
    return fetcher
  }

  /** Saves the rules and makes the process read them at its next ask, as five seconds would. */
  const saveRules = async (rules: Record<string, ReadsRule>): Promise<void> => {
    await store.replaceRules(rules)
    choice.forget?.()
  }

  const read = (
    source: string,
    path: string,
    extra: { key?: string; keys?: string[]; waitMs?: number } = {}
  ): Promise<string> =>
    door
      .requestsOf(source, extra.waitMs ?? 15_000, extra.key)
      .fetch({
        method: 'GET',
        url: `https://${source}/${path}`,
        headers: {},
        ...(extra.keys !== undefined && { keys: extra.keys })
      })
      .then((answer) => answer.body)

  const build = (): void => {
    turns = new GrantingTurns(new InMemoryTurns(), granted)
    choice = createTransportChoice({
      requests: requestsOfMain(),
      database,
      log: silent,
      redisUrl: undefined,
      requestsOver,
      cipher,
      now: () => Date.now()
    })
    door = new OutsideDoor({
      limits: new SourceLimits(new PrismaSourceLimits(database), silent),
      turns,
      choice,
      observer: { observe: () => undefined },
      chance: () => 0
    })
  }

  const limit = (source: string, pauseMs: number | null): Promise<unknown> =>
    database.outsideSourceLimit.create({
      data: { source, ...(pauseMs !== null && { pauseFromMs: pauseMs, pauseToMs: pauseMs }), updatedAt: new Date() }
    })

  /** One request at a time for a source: the ones behind it wait until it ends, and not for a time that a loaded machine can pass. */
  const oneAtOnce = (source: string): Promise<unknown> =>
    database.outsideSourceLimit.create({ data: { source, atOnce: 1, updatedAt: new Date() } })

  beforeAll(async () => {
    const test = await createTestDatabase('fetching_servers_door')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaFetchingServers(database)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    main = new RecordingGuard('main')
    granted = []
  })

  afterEach(async () => {
    await Promise.all(started.splice(0).map((fetcher) => fetcher.stop()))
    await database.outsideFetcher.deleteMany()
    await database.outsideFetchingRules.deleteMany()
    await database.outsideSourceLimit.deleteMany()
  })

  describe('the same reads, with the fetching built in, with one fetcher and with two', () => {
    const reads = ['a', 'b', 'c', 'd', 'e', 'f']

    it('answers every read by the main server with no entry in the list, as on production', async () => {
      build()

      const bodies = await Promise.all(reads.map((path) => read('news.example', path)))

      expect(bodies).toEqual(reads.map(() => 'from main'))
      expect(main.steps).toHaveLength(6)
    })

    it('answers every read by the one fetcher once the main server leaves the sources to it', async () => {
      const second = await register('second')
      await saveRules({ main: NEVER, second: ALL })
      build()

      const bodies = await Promise.all(reads.map((path) => read('news.example', path)))

      expect(bodies).toEqual(reads.map(() => 'from second'))
      expect(second.guard.steps.map(({ url }) => url).sort()).toEqual(
        reads.map((path) => `https://news.example/${path}`)
      )
      expect(main.steps).toEqual([])
    })

    it('shares the reads between two fetchers, each read answered once', async () => {
      const slow = (fetcher: TestFetcher): void => {
        fetcher.guard.behave = async () => {
          await wait(60)
          return answered(fetcher.guard)
        }
      }
      const second = await register('second', 'second', slow)
      const third = await register('third', 'third', slow)
      await saveRules({ main: NEVER, second: ALL, third: ALL })
      build()

      const bodies = await Promise.all(reads.map((path) => read('news.example', path)))

      expect(bodies.sort()).toEqual([
        'from second',
        'from second',
        'from second',
        'from third',
        'from third',
        'from third'
      ])
      const urls = [...second.guard.steps, ...third.guard.steps].map(({ url }) => url).sort()
      expect(urls).toEqual(reads.map((path) => `https://news.example/${path}`))
      expect(main.steps).toEqual([])
    })
  })

  describe('what each server reads', () => {
    it('gives each source by the rule of each server: all, only the sources named, or all but those, with the main server left out of one', async () => {
      await limit('google-news', null)
      const second = await register('second')
      const third = await register('third')
      await saveRules({
        main: { kind: 'except', sources: ['google-news'] },
        second: { kind: 'only', sources: ['google-news'] },
        third: { kind: 'except', sources: ['google-news'] }
      })
      build()

      const news = await Promise.all(['1', '2', '3'].map((path) => read('google-news', path)))
      const sites = await Promise.all(['1', '2', '3', '4', '5', '6'].map((path) => read('site.example', path)))

      expect(news).toEqual(['from second', 'from second', 'from second'])
      expect(new Set(sites)).toEqual(new Set(['from main', 'from third']))
      expect(second.guard.steps.map(({ url }) => new URL(url).host)).toEqual([
        'google-news',
        'google-news',
        'google-news'
      ])
      expect(third.guard.steps.every(({ url }) => new URL(url).host === 'site.example')).toBe(true)
    })

    it('reads nothing at a server that has no rule yet, and nothing at one that is paused, and the main server reads on', async () => {
      const second = await register('second')
      build()

      expect(await read('news.example', 'a')).toBe('from main')
      await saveRules({ second: ALL, main: { kind: 'except', sources: ['feeds'] } })
      expect(await read('news.example', 'b')).toBe('from second')
      await store.pause('second', true)
      await saveRules({ second: ALL, main: ALL })
      expect(await read('news.example', 'c')).toBe('from main')
      expect(second.guard.steps).toHaveLength(1)
    })
  })

  describe('what never goes to a fetching server', () => {
    it('keeps a request with a key, and the values of keys, on the main server, though its rule leaves the source out', async () => {
      const second = await register('second')
      await saveRules({ main: NEVER, second: ALL })
      build()

      expect(await read('tavily', 'a', { key: 'key-id' })).toBe('from main')
      expect(await read('news.example', 'b', { keys: ['the-key'] })).toBe('from main')
      expect(await read('news.example', 'c')).toBe('from second')
      expect(second.guard.steps.map(({ url }) => url)).toEqual(['https://news.example/c'])
    })

    it('keeps a feed whose address may hold a key of its reader (a query, a user, a long piece of its path) on the main server (28.3)', async () => {
      const second = await register('second', 'second', (fetcher) => {
        fetcher.guard.behave = () => Promise.resolve({ status: 200, contentType: 'text/xml', body: feedFrom('second') })
      })
      main.behave = () => Promise.resolve({ status: 200, contentType: 'text/xml', body: feedFrom('main') })
      await saveRules({ main: NEVER, second: ALL })
      build()
      const feed = (address: string): Promise<string> =>
        door
          .requestsOf('news.example', 15_000)
          .fetch({ method: 'GET', url: address, headers: { accept: 'application/rss+xml' }, feed: true })
          .then((answer) => /from (\w+)/.exec(answer.body)?.[0] ?? answer.body)

      expect(await feed('https://news.example/feed?token=abc')).toBe('from main')
      expect(await feed('https://news.example/feed?format=rss')).toBe('from main')
      expect(await feed('https://reader:pass@news.example/feed')).toBe('from main')
      expect(await feed('https://news.example/feed/3f9a8b7c6d5e4f3a2b1c0d9e')).toBe('from main')
      // A bare address is public, and goes to the fetching server that the rules give it
      expect(await feed('https://news.example/rss')).toBe('from second')
      expect(await feed('https://news.example/news/feed.xml')).toBe('from second')
      expect(second.guard.steps.map(({ url }) => url)).toEqual([
        'https://news.example/rss',
        'https://news.example/news/feed.xml'
      ])
    })

    it("lets the service's own read of a page of the library go with a query, since the library is public, and a named source with the query of its search", async () => {
      await register('second', 'second', (fetcher) => {
        fetcher.guard.behave = () => Promise.resolve({ status: 200, contentType: 'text/xml', body: feedFrom('second') })
      })
      await saveRules({ main: NEVER, second: ALL })
      build()
      const own = await door
        .requestsOf('news.example', 15_000)
        .fetch({ method: 'GET', url: 'https://news.example/?feed=rss2', headers: {}, own: true })
      const named = await door
        .requestsOf('google-news', 15_000)
        .fetch({ method: 'GET', url: 'https://news.google.com/rss/search?q=news', headers: {}, feed: true })

      expect([own.body, named.body]).toEqual([feedFrom('second'), feedFrom('second')])
      expect(main.steps).toEqual([])
    })

    it('leaves out a server that does not know the secret, as one that was never asked: with no other the request has no turn', async () => {
      const wrong = await register('wrong')
      await database.outsideFetcher.update({
        where: { name: 'wrong' },
        data: { sealedSecret: cipher.encrypt('another-secret-another-secret-another', fetcherSecretPlace('wrong')) }
      })
      await saveRules({ main: NEVER, wrong: ALL })
      build()

      await expect(read('news.example', 'a', { waitMs: 1500 })).rejects.toBeInstanceOf(OutsideNoTurn)
      expect(wrong.guard.steps).toEqual([])
    })

    it('asks the next server when the first does not know the secret, and the request is answered once', async () => {
      await register('wrong')
      await database.outsideFetcher.update({
        where: { name: 'wrong' },
        data: { sealedSecret: cipher.encrypt('another-secret-another-secret-another', fetcherSecretPlace('wrong')) }
      })
      const right = await register('right')
      await saveRules({ main: NEVER, wrong: ALL, right: ALL })
      build()

      expect(await read('news.example', 'a')).toBe('from right')
      expect(right.guard.steps).toHaveLength(1)
    })

    it('refuses a private address at the fetcher, by its own guard of addresses, and the caller gets the refusal', async () => {
      const real = new TestFetcher('real', undefined, new HttpsGuardedFetcher())
      await real.start()
      started.push(real)
      await store.add(
        {
          name: 'real',
          address: real.address,
          publicAddress: 'real',
          sealedSecret: cipher.encrypt(real.secret, fetcherSecretPlace('real'))
        },
        true
      )
      await saveRules({ main: NEVER, real: ALL })
      build()

      const refused = door
        .requestsOf('127.0.0.1', 5000)
        .fetch({ method: 'GET', url: 'https://127.0.0.1/feed', headers: {} })

      await expect(refused).rejects.toBeInstanceOf(DataRequestRefused)
      await expect(refused).rejects.toMatchObject({ refusal: 'forbidden-address' })
    })
  })

  describe('two fetchers of one public address', () => {
    it('share one limit: no two of their requests are nearer than its pause', async () => {
      await limit('shared.example', 300)
      const second = await register('second', 'shared')
      const third = await register('third', 'shared')
      await saveRules({ main: NEVER, second: ALL, third: ALL })
      build()

      await Promise.all(['a', 'b', 'c', 'd'].map((path) => read('shared.example', path)))

      // Kept from the moments the door asked at, which the pause counts from, and not from those at which the fetchers got the requests
      expect(granted).toHaveLength(4)
      for (let index = 1; index < granted.length; index += 1) {
        expect((granted[index] as Grant).at - (granted[index - 1] as Grant).at).toBeGreaterThanOrEqual(300)
      }
      expect(second.guard.steps.length + third.guard.steps.length).toBe(4)
    })

    it('have a limit each when their public addresses are two, and go out together', async () => {
      await limit('apart.example', 400)
      const second = await register('second', 'out-one')
      const third = await register('third', 'out-two')
      await saveRules({ main: NEVER, second: ALL, third: ALL })
      build()

      await Promise.all(['a', 'b'].map((path) => read('apart.example', path)))

      expect(second.guard.steps).toHaveLength(1)
      expect(third.guard.steps).toHaveLength(1)
      // Two lanes, each asked once and granted at once: neither waited for the pause of the other
      expect(granted).toHaveLength(2)
      expect(turns.asks).toBe(2)
    })
  })

  describe('one of two that stops in the middle', () => {
    it('finishes the request it had sent (as a failure, never given to the other) and leaves the next ones to the one that answers', async () => {
      const held = gate()
      const second = await register('second', 'second', (fetcher) => {
        fetcher.guard.behave = async (step) => {
          if (step.url.pathname === '/x1') await held.opened
          return answered(fetcher.guard)
        }
      })
      const third = await register('third')
      await saveRules({ main: NEVER, second: ALL, third: ALL })
      build()

      const lost = read('news.example', 'x1')
      await until(() => reached(second, 'x1'))
      await second.stop()

      await expect(lost).rejects.toBeInstanceOf(DataRequestFailed)
      const later = await Promise.all(['x2', 'x3', 'x4'].map((path) => read('news.example', path)))
      held.open()

      expect(later).toEqual(['from third', 'from third', 'from third'])
      expect(third.guard.steps.map(({ url }) => new URL(url).pathname)).toEqual(expect.not.arrayContaining(['/x1']))
    })
  })

  describe('a list that changes while requests wait, with no restart', () => {
    it('gives a server that was added, and takes from one that is paused, from the next turn of the requests that wait', async () => {
      await oneAtOnce('wait.example')
      const held = gate()
      main.behave = async (step) => {
        if (step.url.pathname === '/a') await held.opened
        return answered(main)
      }
      build()
      const first = read('wait.example', 'a')
      await until(() => main.steps.length === 1)
      const rest = ['b', 'c', 'd', 'e'].map((path) => read('wait.example', path))

      // The rest wait in the line of their source behind the one that is under way, and belong to no server: a server comes into the list now
      const late = await register('late')
      await saveRules({ main: { kind: 'except', sources: ['feeds'] }, late: ALL })
      // The main server is busy with the first until the rest are answered, so that no other choice than the new server is left to them
      const answers = await Promise.all(rest)
      held.open()
      expect(await first).toBe('from main')
      expect(answers).toEqual(['from late', 'from late', 'from late', 'from late'])
      expect(main.steps).toHaveLength(1)

      await store.pause('late', true)
      await saveRules({ main: ALL, late: ALL })
      expect(await read('wait.example', 'f')).toBe('from main')
      expect(late.guard.steps).toHaveLength(4)
    })

    it('lets two servers change their sources with each other while each has requests waiting, under way and refused: each is answered once', async () => {
      await oneAtOnce('google-news')
      await oneAtOnce('swap.example')
      const underWay = gate()
      const second = await register('second', 'second', (fetcher) => {
        fetcher.guard.behave = async (step) => {
          if (step.url.pathname === '/g1') await underWay.opened
          return answered(fetcher.guard)
        }
      })
      const third = await register('third', 'third', (fetcher) => {
        fetcher.guard.behave = async (step) => {
          if (step.url.pathname === '/h1') {
            await underWay.opened
            throw new DataRequestFailed('swap.example answered 429', 429)
          }
          return answered(fetcher.guard)
        }
      })
      await saveRules({
        main: NEVER,
        second: { kind: 'only', sources: ['google-news'] },
        third: { kind: 'only', sources: ['feeds'] }
      })
      build()

      const ask = (source: string, paths: string[]): Array<Promise<unknown>> =>
        paths.map((path) => read(source, path).catch((error: unknown) => error))
      // The first of each is under way before the others ask, and the others wait behind it, one at a time for a source
      const news = ask('google-news', ['g1'])
      const sites = ask('swap.example', ['h1'])
      await until(() => reached(second, 'g1') && reached(third, 'h1'))
      news.push(...ask('google-news', ['g2', 'g3']))
      sites.push(...ask('swap.example', ['h2', 'h3']))
      // The two have a request under way, and two each that wait for their turn: they change their sources with each other
      await saveRules({
        main: NEVER,
        second: { kind: 'only', sources: ['feeds'] },
        third: { kind: 'only', sources: ['google-news'] }
      })
      underWay.open()
      const [g1, g2, g3] = await Promise.all(news)
      const [h1, h2, h3] = await Promise.all(sites)

      // The one under way is finished by the server that sent it, though that server no longer reads its source, and a refusal never moves
      expect(g1).toBe('from second')
      expect(h1).toBeInstanceOf(DataRequestFailed)
      // Those that waited meet the new rules
      expect([g2, g3]).toEqual(['from third', 'from third'])
      expect([h2, h3]).toEqual(['from second', 'from second'])
      const urls = [...second.guard.steps, ...third.guard.steps].map(({ url }) => url).sort()
      expect(urls).toEqual(
        ['g1', 'g2', 'g3']
          .map((path) => `https://google-news/${path}`)
          .concat(['h1', 'h2', 'h3'].map((path) => `https://swap.example/${path}`))
          .sort()
      )
      expect(main.steps).toEqual([])
    })
  })

  describe('the door that a process builds', () => {
    it('reads the list from the store where it holds the key pair of the secrets, and built in only where it holds none', async () => {
      const second = await register('second')
      await saveRules({ main: NEVER, second: ALL })
      const parts = { requests: requestsOfMain(), database, log: silent, redisUrl: undefined }
      const { door: runner } = createOutsideDoor({ ...parts, requestsOver, cipher })
      const { door: api } = createOutsideDoor(parts)
      const spec = { method: 'GET', url: 'https://news.example/a', headers: {} } as const

      expect((await runner.requestsOf('news.example', 5000).fetch(spec)).body).toBe('from second')
      expect((await api.requestsOf('news.example', 5000).fetch(spec)).body).toBe('from main')
      expect(second.guard.steps).toHaveLength(1)
    })
  })
})
