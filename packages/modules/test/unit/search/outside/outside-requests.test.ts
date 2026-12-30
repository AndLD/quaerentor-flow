import type { DataRequestSpec } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import { OutsideDoor, type OutsideEvent, UNOBSERVED } from '../../../../src/search/application/outside-door.js'
import { OutsideRequests } from '../../../../src/search/application/outside-requests.js'
import type { OutsideTally } from '../../../../src/search/application/outside-tally.js'
import { NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { BuiltInTransport, OnlyTransport } from '../../../../src/search/infrastructure/outside/built-in-transport.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'

const FEED = '<?xml version="1.0"?><rss version="2.0"><channel><item><title>a</title></item></channel></rss>'
const SPEC = (url: string): DataRequestSpec => ({ method: 'GET', url, headers: {}, feed: true })

describe('the guarded requests, read through the door (28.3)', () => {
  let now: number
  const slept: number[] = []
  const sent: DataRequestSpec[] = []
  const asked: string[] = []
  const events: OutsideEvent[] = []
  let limits: Record<string, SourceLimit>
  let answers: (spec: DataRequestSpec) => Promise<{ status: number; contentType: string; body: string }>

  const requestsOf = (options: ConstructorParameters<typeof OutsideRequests>[2]): OutsideRequests =>
    new OutsideRequests(
      new OutsideDoor({
        limits: {
          limitOf: (source) => {
            asked.push(source)
            return Promise.resolve(limits[source] ?? NO_LIMIT)
          }
        },
        turns: new InMemoryTurns(),
        choice: new OnlyTransport(
          new BuiltInTransport({
            fetch: (spec) => {
              sent.push(spec)
              return answers(spec)
            }
          })
        ),
        observer: { ...UNOBSERVED, observe: (event) => events.push(event) },
        now: () => now,
        sleep: (ms) => {
          slept.push(ms)
          now += ms
          return Promise.resolve()
        },
        chance: () => 0.5
      }),
      { textAt: (html, selector) => `${html}|${selector}` },
      options
    )

  beforeEach(() => {
    now = 1_000_000
    slept.length = 0
    sent.length = 0
    asked.length = 0
    events.length = 0
    limits = {}
    answers = () => Promise.resolve({ status: 200, contentType: 'application/rss+xml', body: FEED })
  })

  it('asks each address at the source of its host, Google News by its name, and sends it as it was given', async () => {
    const requests = requestsOf({ maxWaitMs: 1000 })

    await requests.fetch(SPEC('https://News.Example/rss'))
    await requests.fetch(SPEC('https://news.google.com/rss/search?q=a'))

    expect(asked).toEqual(['news.example', 'google-news'])
    expect(sent.map(({ url }) => url)).toEqual(['https://News.Example/rss', 'https://news.google.com/rss/search?q=a'])
  })

  it('reads the nine feeds of a bot all at once, as fast as one, with no wait, no turn and no sleep', async () => {
    let inside = 0
    let most = 0
    answers = async () => {
      inside += 1
      most = Math.max(most, inside)
      await new Promise((resolve) => setTimeout(resolve, 30))
      inside -= 1
      return { status: 200, contentType: 'application/rss+xml', body: FEED }
    }
    const requests = requestsOf({ maxWaitMs: 1000 })
    const started = Date.now()

    await Promise.all(
      Array.from({ length: 9 }, (_, index) => requests.fetch(SPEC(`https://host${String(index)}.example/rss`)))
    )

    expect(most).toBe(9)
    expect(Date.now() - started).toBeLessThan(30 * 9)
    expect(slept).toEqual([])
    expect(events.every(({ waitedMs }) => waitedMs === 0)).toBe(true)
  })

  it('tries a feed that fails once again, and answers', async () => {
    let tries = 0
    answers = () =>
      ++tries === 1
        ? Promise.reject(new DataRequestFailed('news.example answered 502', 502))
        : Promise.resolve({ status: 200, contentType: 'application/rss+xml', body: FEED })

    const answer = await requestsOf({ maxWaitMs: 1000 }).fetch(SPEC('https://news.example/rss'))

    expect(answer.body).toBe(FEED)
    expect(sent).toHaveLength(2)
    expect(slept).toEqual([2000])
  })

  it('holds a source whose limit an admin has switched on, and lets the others go at once', async () => {
    limits = { 'slow.example': { ...NO_LIMIT, pause: { fromMs: 5000, toMs: 5000 } } }
    const requests = requestsOf({ maxWaitMs: 60_000 })

    await requests.fetch(SPEC('https://slow.example/a'))
    await requests.fetch(SPEC('https://slow.example/b'))
    await requests.fetch(SPEC('https://fast.example/a'))
    await requests.fetch(SPEC('https://fast.example/b'))

    expect(slept.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThanOrEqual(5000)
    expect(events.filter(({ source }) => source === 'fast.example').every(({ waitedMs }) => waitedMs === 0)).toBe(true)
  })

  it('gives each host its own tally, which adds up in the run’s', async () => {
    const door = new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(NO_LIMIT) },
      turns: new InMemoryTurns(),
      choice: new OnlyTransport(new BuiltInTransport({ fetch: () => answers(SPEC('https://x/')) })),
      observer: UNOBSERVED,
      sleep: () => Promise.resolve()
    })
    const total: OutsideTally = door.tallyOf('feeds', { patienceMs: Number.POSITIVE_INFINITY })
    let tries = 0
    answers = () =>
      ++tries % 2 === 1
        ? Promise.reject(new DataRequestFailed('answered 502', 502))
        : Promise.resolve({ status: 200, contentType: 'application/rss+xml', body: FEED })
    const requests = new OutsideRequests(door, { textAt: () => undefined }, { maxWaitMs: 1000, total })

    await requests.fetch(SPEC('https://a.example/rss'))
    await requests.fetch(SPEC('https://b.example/rss'))

    expect(total.triedAgain).toBe(2)
    expect(total.exhausted).toBe(false)
  })

  it('tells a request with no turn as a request that gave no usable answer, and one with no address as it does', async () => {
    limits = { 'busy.example': { ...NO_LIMIT, atOnce: 0 } }

    await expect(requestsOf({ maxWaitMs: 50 }).fetch(SPEC('https://busy.example/rss'))).rejects.toBeInstanceOf(
      DataRequestFailed
    )
    await expect(requestsOf({ maxWaitMs: 50 }).fetch(SPEC('not an address'))).rejects.toThrow(
      'the address cannot be read'
    )
    expect(sent).toEqual([])
  })

  it('tries a request once when it is told to, as a test that a person waits for is', async () => {
    answers = () => Promise.reject(new DataRequestFailed('answered 502', 502))

    await expect(
      requestsOf({ maxWaitMs: 1000, maxTries: 1 }).fetch(SPEC('https://news.example/rss'))
    ).rejects.toMatchObject({ status: 502 })
    expect(sent).toHaveLength(1)
  })

  it('reads a value from a page as the guarded request does', () => {
    expect(requestsOf({ maxWaitMs: 1 }).textAt('<p>a</p>', 'p')).toBe('<p>a</p>|p')
  })
})
