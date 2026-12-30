import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { DataRequests } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import { OutsideDoor } from '../../../../src/search/application/outside-door.js'
import { SourceLimits } from '../../../../src/search/application/outside-limits.js'
import type { TransportChoice } from '../../../../src/search/application/outside-transport.js'
import { fetcherSecretPlace, type ReadsRule } from '../../../../src/search/domain/fetching-servers.js'
import { HtmlPageReader } from '../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { createTransportChoice } from '../../../../src/search/infrastructure/outside/create-outside-door.js'
import { PrismaFetchingServers } from '../../../../src/search/infrastructure/outside/prisma-fetching-servers.js'
import { PrismaSourceLimits } from '../../../../src/search/infrastructure/outside/prisma-source-limits.js'
import { InMemoryFetcherLoad, InMemoryTurns } from '../../../../src/queue/index.js'
import type { OutsideEvent } from '../../../../src/search/application/outside-door.js'
import { FakeCipher } from '../../../support/fake-cipher.js'
import { createTestDatabase } from '../../support/test-database.js'
import { RecordingGuard, requestsOver, silent, TestFetcher } from '../../../support/search/fetcher-fixture.js'

const NEVER: ReadsRule = { kind: 'only', sources: [] }
const ALL: ReadsRule = { kind: 'all' }

/**
 * What 28.4 left open for whoever merged second (its log, "For 28.2"): with the tries of 28.2, a request that a server has sent keeps that server for its further
 * tries, under changed rules and under a pause, and a refusal's pause stays with the address that was refused, whatever the rules say.
 */
describe('the tries of a request, with the servers changing under it', () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaFetchingServers
  const cipher = new FakeCipher()
  const started: TestFetcher[] = []
  let main: RecordingGuard
  let choice: TransportChoice
  let door: OutsideDoor
  let clock: number
  let load: InMemoryFetcherLoad
  let events: OutsideEvent[]
  /** What the door does while it waits between two tries: a test changes the servers there, as an admin would. */
  let whileWaiting: () => Promise<void>

  const register = async (name: string): Promise<TestFetcher> => {
    const fetcher = new TestFetcher(name)
    await fetcher.start()
    started.push(fetcher)
    await store.add(
      {
        name,
        address: fetcher.address,
        publicAddress: name,
        sealedSecret: cipher.encrypt(fetcher.secret, fetcherSecretPlace(name))
      },
      true
    )
    return fetcher
  }

  const save = async (rules: Record<string, ReadsRule>): Promise<void> => {
    await store.replaceRules(rules)
    choice.forget?.()
  }

  const send = (path: string): Promise<string> =>
    door
      .send({
        source: 'news.example',
        maxWaitMs: 10 * 60_000,
        spec: { method: 'GET', url: `https://news.example/${path}`, headers: {} }
      })
      .then((answer) => answer.body)

  beforeAll(async () => {
    const test = await createTestDatabase('fetching_servers_tries')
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
    clock = 1_000_000
    load = new InMemoryFetcherLoad()
    events = []
    whileWaiting = () => Promise.resolve()
    choice = createTransportChoice(
      {
        requests: new DataRequests(main, { anyBlocked: () => Promise.resolve(false) }, new HtmlPageReader(), silent, {
          record: () => Promise.resolve()
        }),
        database,
        log: silent,
        redisUrl: undefined,
        requestsOver,
        cipher,
        now: () => clock
      },
      undefined,
      load
    )
    door = new OutsideDoor({
      limits: new SourceLimits(new PrismaSourceLimits(database), silent),
      turns: new InMemoryTurns(),
      choice,
      observer: {
        observe: (event) => {
          events.push(event)
        }
      },
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
        await whileWaiting()
      },
      chance: () => 0
    })
  })

  afterEach(async () => {
    await Promise.all(started.splice(0).map((fetcher) => fetcher.stop()))
    await database.outsideFetcher.deleteMany()
    await database.outsideFetchingRules.deleteMany()
    await database.outsideSourceLimit.deleteMany()
  })

  /** A server that loses its connection to the site at the first try and answers the second. */
  const losesOnce = (fetcher: TestFetcher): void => {
    let tries = 0
    fetcher.guard.behave = () => {
      tries += 1
      return tries === 1
        ? Promise.reject(new DataRequestFailed('the connection was lost'))
        : Promise.resolve({ status: 200, contentType: 'text/xml', body: `from ${fetcher.name}` })
    }
  }

  it('makes its further tries at the server that sent it, though the rules have taken the source away from that server', async () => {
    const second = await register('second')
    const third = await register('third')
    losesOnce(second)
    await save({ main: NEVER, second: ALL, third: NEVER })
    let other = ''
    whileWaiting = async () => {
      // An admin moves the source to the third server in one save, while the request waits for its second try
      await save({ main: NEVER, second: NEVER, third: ALL })
      whileWaiting = () => Promise.resolve()
      other = await send('another')
    }

    const body = await send('first')

    expect(body).toBe('from second')
    expect(second.guard.steps.map(({ url }) => url)).toEqual([
      'https://news.example/first',
      'https://news.example/first'
    ])
    // The request that came after the change went to the server that the new rules gave it, and the first was neither lost nor sent twice to it
    expect(other).toBe('from third')
    expect(third.guard.steps.map(({ url }) => url)).toEqual(['https://news.example/another'])
    expect(main.steps).toEqual([])
  })

  it('makes its further tries at a server that is paused meanwhile, which takes nothing new', async () => {
    const second = await register('second')
    const third = await register('third')
    losesOnce(second)
    await save({ main: NEVER, second: ALL, third: ALL })
    // Held to the second server for the first request alone, by the third being the one that is busier
    third.guard.behave = () => Promise.resolve({ status: 200, contentType: 'text/xml', body: 'from third' })
    let other = ''
    whileWaiting = async () => {
      await store.pause('second', true)
      choice.forget?.()
      whileWaiting = () => Promise.resolve()
      other = await send('another')
    }

    const body = await send('first')

    expect(body).toBe('from second')
    expect(second.guard.steps.map(({ url }) => url)).toEqual([
      'https://news.example/first',
      'https://news.example/first'
    ])
    expect(other).toBe('from third')
    expect(third.guard.steps.map(({ url }) => url)).toEqual(['https://news.example/another'])
  })

  it('keeps the pause that a refusal set with the address that was refused: the server that gets the source anew has none of its own, and the first still waits', async () => {
    const second = await register('second')
    await register('third')
    let tries = 0
    second.guard.behave = () => {
      tries += 1
      return Promise.resolve(
        tries === 1
          ? { status: 429, contentType: 'text/html', body: 'slow down' }
          : { status: 200, contentType: 'text/xml', body: 'from second' }
      )
    }
    await save({ main: NEVER, second: ALL, third: NEVER })
    let other = ''
    const clockForOther: [number, number] = [0, 0]
    whileWaiting = async () => {
      whileWaiting = () => Promise.resolve()
      await save({ main: NEVER, second: NEVER, third: ALL })
      clockForOther[0] = clock
      other = await send('another')
      clockForOther[1] = clock
    }

    const startedAt = clock
    const body = await send('first')

    // The refusal paused the source at the address of the second server, for 30 seconds (less a tenth, by the chance of this test), and the request tried again there when it was over
    expect(body).toBe('from second')
    expect(second.guard.steps).toHaveLength(2)
    expect(clock - startedAt).toBeGreaterThanOrEqual(27_000)
    // The third server's address was not refused: its request needed no wait of its own
    expect(other).toBe('from third')
    expect(clockForOther[1]).toBe(clockForOther[0])
  })

  it('counts a request as the server`s until it ends, the wait between its tries included, and names the server in what it counts', async () => {
    const second = await register('second')
    losesOnce(second)
    await save({ main: NEVER, second: ALL })
    const whileTrying: Array<ReadonlyMap<string, number>> = []
    whileWaiting = async () => {
      whileTrying.push(await load.all())
    }

    await send('first')

    // Waiting for its second try, the request was the second server's: a pause now would leave it to finish, and a taking away would wait for it
    expect(whileTrying.map((open) => open.get('second'))).toEqual([1])
    expect((await load.all()).get('second')).toBeUndefined()
    expect(events).toEqual([
      expect.objectContaining({ source: 'news.example', server: 'second', outcome: 'answered', tries: 2 })
    ])
  })

  it('counts a request that no server could take as no one`s, and the main server`s as `main`', async () => {
    await save({ main: ALL })

    await send('first')

    expect(events).toEqual([expect.objectContaining({ server: 'main', outcome: 'answered' })])
    expect(await load.all()).toEqual(new Map())
  })
})
