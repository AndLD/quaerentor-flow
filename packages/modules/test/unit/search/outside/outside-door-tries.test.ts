import type { DataRequestSpec } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed, DataRequestRefused } from '../../../../src/search/application/guarded-fetcher.js'
import {
  type OutsideEvent,
  OutsideDoor,
  OutsideNoTurn,
  type OutsideObserver
} from '../../../../src/search/application/outside-door.js'
import { OutsideTally } from '../../../../src/search/application/outside-tally.js'
import { type OutsideTransport, TransportUnavailable } from '../../../../src/search/application/outside-transport.js'
import { GOOGLE_NEWS_SOURCE, NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { InMemoryTurns } from '../../../../src/queue/index.js'

const FEED = '<?xml version="1.0"?><rss version="2.0"><channel><item><title>a</title></item></channel></rss>'
const EMPTY_FEED = '<?xml version="1.0"?><rss version="2.0"><channel><title>none</title></channel></rss>'
const PAGE = '<!DOCTYPE html><html><body>Before you continue</body></html>'
const SPEC: DataRequestSpec = { method: 'GET', url: 'https://news.example/rss', headers: {}, feed: true }

/** What a transport does at each try: an answer's body, a failure, or a function of the time. */
type Step = string | Error
const ok = (body = FEED): Step => body
const failed = (status: number, retryAfterMs?: number): Error =>
  new DataRequestFailed(`news.example answered ${String(status)}`, status, retryAfterMs)

describe('the tries of a request at the door of the outside sources', () => {
  let now: number
  let turns: InMemoryTurns
  const slept: number[] = []
  const events: OutsideEvent[] = []
  const logged: { level: string; message: string; fields: Record<string, unknown> }[] = []
  let limit: SourceLimit
  let candidates: OutsideTransport[]
  const observer: OutsideObserver = { observe: (event) => events.push(event), leftOut: () => undefined }

  /** A transport that goes through its steps in order, the last one for every try after; `sentAt` holds the time of each. */
  const transportAt = (
    address: string,
    steps: Step[]
  ): OutsideTransport & { sentAt: number[]; sent: DataRequestSpec[] } => {
    const sentAt: number[] = []
    const sent: DataRequestSpec[] = []
    return {
      address,
      sentAt,
      sent,
      fetch: (spec) => {
        sentAt.push(now)
        sent.push(spec)
        const step = steps[Math.min(sentAt.length - 1, steps.length - 1)] as Step
        return step instanceof Error
          ? Promise.reject(step)
          : Promise.resolve({ status: 200, contentType: 'application/rss+xml', body: step })
      }
    }
  }

  const door = (chance = () => 0.5): OutsideDoor =>
    new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(limit) },
      turns,
      choice: { candidatesOf: () => candidates },
      observer,
      now: () => now,
      sleep: (ms) => {
        slept.push(ms)
        now += ms
        return Promise.resolve()
      },
      chance,
      ticket: (() => {
        let count = 0
        return () => `ticket-${String((count += 1))}`
      })(),
      log: {
        info: (fields, message) => logged.push({ level: 'info', message, fields }),
        warn: (fields, message) => logged.push({ level: 'warn', message, fields })
      }
    })

  const send = (
    sent: OutsideDoor,
    parts: Partial<{ source: string; spec: DataRequestSpec; tally: OutsideTally; maxWaitMs: number }> = {}
  ): ReturnType<OutsideDoor['send']> =>
    sent.send({
      source: parts.source ?? 'example.com',
      maxWaitMs: parts.maxWaitMs ?? 60 * 60 * 1000,
      spec: parts.spec ?? SPEC,
      ...(parts.tally && { tally: parts.tally })
    })

  beforeEach(() => {
    now = 10_000_000
    turns = new InMemoryTurns()
    limit = NO_LIMIT
    candidates = [transportAt('main', [ok()])]
    slept.length = 0
    events.length = 0
    logged.length = 0
  })

  describe('after a 429, or a 503 that names a wait', () => {
    it('pauses the source at the address for 30 seconds, tries again after it, and counts the refusal and the wait', async () => {
      const transport = transportAt('main', [failed(429), ok()])
      candidates = [transport]
      const tally = new OutsideTally('example.com')

      const answer = await send(door(), { tally })

      expect(answer.body).toBe(FEED)
      expect(transport.sentAt).toEqual([10_000_000, 10_030_000])
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now - 1)).toBe(10_030_000)
      expect(tally).toMatchObject({ waitedMs: 30_000, refused: 1, triedAgain: 1, exhausted: false })
      expect(events).toEqual([
        { source: 'example.com', address: 'main', outcome: 'answered', waitedMs: 30_000, tries: 2, refusals: 1 }
      ])
      expect(logged.map(({ level, message }) => `${level}: ${message}`)).toEqual([
        'info: an outside request is tried again'
      ])
    })

    it('keeps the wait that the site names, a 503 as a 429', async () => {
      const transport = transportAt('main', [failed(503, 45_000), ok()])
      candidates = [transport]

      await send(door())

      expect(transport.sentAt).toEqual([10_000_000, 10_045_000])
    })

    it('waits 30 seconds, then 2 minutes, then 4 and 8, and goes the way it was going while the site refuses, with five tries', async () => {
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(429), failed(429), failed(429), ok()])
      candidates = [transport]

      await send(door())

      expect(transport.sentAt.map((at) => at - 10_000_000)).toEqual([0, 30_000, 150_000, 390_000])
    })

    it('makes three tries by default, then lets the failure go, with the source still paused for the others', async () => {
      const transport = transportAt('main', [failed(429)])
      candidates = [transport]
      const tally = new OutsideTally('example.com')

      await expect(send(door(), { tally })).rejects.toMatchObject({ status: 429 })

      expect(transport.sentAt).toHaveLength(3)
      expect(tally).toMatchObject({ refused: 3, triedAgain: 2, waitedMs: 150_000 })
      // The last refusal pauses it too, for the 4 minutes that the next try would have waited
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBe(now + 240_000)
      expect(events.at(-1)).toMatchObject({ outcome: 'failed', status: 429, tries: 3, refusals: 3 })
      expect(logged.at(-1)).toMatchObject({ level: 'warn', message: 'an outside request was given up after its tries' })
    })

    it.each([
      [1, 1, 0],
      [2, 2, 30_000],
      [3, 3, 150_000],
      [5, 4, 390_000]
    ])(
      'with %i tries makes %i and waits %i milliseconds when the site refuses every time',
      async (tries, made, waited) => {
        limit = { ...NO_LIMIT, tries }
        const transport = transportAt('main', [failed(429)])
        candidates = [transport]
        const tally = new OutsideTally('example.com')

        await expect(send(door(), { tally })).rejects.toMatchObject({ status: 429 })

        expect(transport.sentAt).toHaveLength(made)
        expect(tally.waitedMs).toBe(waited)
      }
    )

    it('stops when the run would wait past ten minutes in all, and says its source has ended for the run', async () => {
      // 30 + 120 + 240 seconds are spent after three tries; the 8 minutes that the fourth would wait would make it past ten
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(429)])
      candidates = [transport]
      const tally = new OutsideTally('example.com')

      await expect(send(door(), { tally })).rejects.toMatchObject({ status: 429 })

      expect(transport.sentAt).toHaveLength(4)
      expect(tally).toMatchObject({ waitedMs: 390_000, exhausted: true })
      expect(logged.at(-1)?.message).toBe(
        'an outside request was given up: the run has waited for the source as long as it may'
      )
    })

    it('counts the waits of the run’s requests together, not each request’s own', async () => {
      const tally = new OutsideTally('example.com')
      candidates = [transportAt('main', [failed(429), ok()])]
      await send(door(), { tally })
      candidates = [transportAt('main', [failed(429), failed(429), ok()])]
      await send(door(), { tally })

      expect(tally.waitedMs).toBe(30_000 + 30_000 + 120_000)
      expect(tally.exhausted).toBe(false)
    })

    it('holds back the next request of any bot while the source is paused, a source with no limit as one with a limit', async () => {
      const first = transportAt('main', [failed(429), ok()])
      candidates = [first]
      await expect(send(door(), { spec: SPEC }).then(() => 'answered')).resolves.toBe('answered')

      // Another bot's request, at the moment a pause of two minutes has just been set
      await turns.pause({ source: 'example.com', key: '' }, 'main', now + 120_000)
      const second = transportAt('main', [ok()])
      candidates = [second]
      const began = now
      await send(door())

      expect(second.sentAt).toEqual([began + 120_000])
      expect(events.at(-1)).toMatchObject({ outcome: 'answered', waitedMs: 120_000 })
    })

    it('holds back a source with a limit of its own as well, whatever its pause between requests', async () => {
      limit = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }
      const transport = transportAt('main', [failed(429), ok()])
      candidates = [transport]

      await send(door(), { source: GOOGLE_NEWS_SOURCE })

      expect((transport.sentAt[1] ?? 0) - (transport.sentAt[0] ?? 0)).toBeGreaterThanOrEqual(30_000)
    })

    it('never asks another address: a try again goes to the server that sent the first, though the choice has changed', async () => {
      const first = transportAt('main', [failed(429), ok()])
      const other = transportAt('other', [ok()])
      candidates = [first, other]
      let asked = 0
      const changing: OutsideDoor = new OutsideDoor({
        limits: { limitOf: () => Promise.resolve(limit) },
        turns,
        choice: { candidatesOf: () => ((asked += 1) === 1 ? [first, other] : [other]) },
        observer,
        now: () => now,
        sleep: (ms) => {
          now += ms
          return Promise.resolve()
        },
        chance: () => 0.5
      })

      await send(changing)

      expect(first.sentAt).toHaveLength(2)
      expect(other.sentAt).toHaveLength(0)
    })

    it('lets another bot’s request go by an address that was not refused, while this one is paused', async () => {
      const refused = transportAt('main', [failed(429), ok()])
      const spare = transportAt('spare', [ok()])
      candidates = [refused, spare]
      await send(door())
      // The first request went to the first address, which was paused; the next goes to the one that is free
      await turns.pause({ source: 'example.com', key: '' }, 'main', now + 60_000)
      const began = now

      await send(door())

      expect(spare.sentAt).toEqual([began])
    })
  })

  describe('after a timeout, a lost connection or another 5xx', () => {
    it('tries again after 2 seconds, then 8, with three tries', async () => {
      const transport = transportAt('main', [
        new DataRequestRefused('timeout', 'news.example'),
        new DataRequestFailed('news.example: socket hang up'),
        ok()
      ])
      candidates = [transport]
      const tally = new OutsideTally('example.com')

      await send(door(), { tally })

      expect(transport.sentAt.map((at) => at - 10_000_000)).toEqual([0, 2000, 10_000])
      expect(slept).toEqual([2000, 8000])
      expect(tally).toMatchObject({ waitedMs: 10_000, refused: 0, triedAgain: 2 })
    })

    it.each([500, 502, 504, 503])('tries a %i again', async (status) => {
      const transport = transportAt('main', [failed(status), ok()])
      candidates = [transport]

      await send(door())

      expect(transport.sentAt).toHaveLength(2)
      expect(slept).toEqual([2000])
    })

    it('does not pause the source for it, only waits', async () => {
      candidates = [transportAt('main', [failed(500), ok()])]

      await send(door())

      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBe(0)
    })

    it('doubles the wait past the third try, with five tries: 16 and then 32 seconds', async () => {
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(500)])
      candidates = [transport]

      await expect(send(door())).rejects.toMatchObject({ status: 500 })

      expect(slept).toEqual([2000, 8000, 16_000, 32_000])
      expect(transport.sentAt).toHaveLength(5)
    })

    it('makes one try with one try, and three at most by default', async () => {
      const transport = transportAt('main', [failed(500)])
      candidates = [transport]
      limit = { ...NO_LIMIT, tries: 1 }
      await expect(send(door())).rejects.toBeInstanceOf(DataRequestFailed)
      expect(transport.sentAt).toHaveLength(1)

      limit = NO_LIMIT
      await expect(send(door())).rejects.toBeInstanceOf(DataRequestFailed)
      expect(transport.sentAt).toHaveLength(4)
    })
  })

  describe('after a success that is not what was asked for', () => {
    it.each([
      ['a web page', PAGE],
      ['a cut text', '<rss><channel><item><title>a</title></item><ite']
    ])('tries %s from another source again as a lost connection', async (_name, body) => {
      const transport = transportAt('main', [ok(body), ok()])
      candidates = [transport]

      const answer = await send(door())

      expect(answer.body).toBe(FEED)
      expect(slept).toEqual([2000])
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBe(0)
    })

    it.each([
      ['a web page', PAGE],
      ['a cut text', '<rss><channel><item><title>a</title></item><ite']
    ])('takes %s from Google News as a 429: the source is paused for 30 seconds', async (_name, body) => {
      const transport = transportAt('main', [ok(body), ok()])
      candidates = [transport]
      const tally = new OutsideTally(GOOGLE_NEWS_SOURCE)

      await send(door(), { source: GOOGLE_NEWS_SOURCE, tally })

      expect(transport.sentAt.map((at) => at - 10_000_000)).toEqual([0, 30_000])
      expect(tally).toMatchObject({ refused: 1, waitedMs: 30_000 })
    })

    it('lets the failure go with the words of what came, after the last try', async () => {
      candidates = [transportAt('main', [ok(PAGE)])]

      await expect(send(door())).rejects.toThrow('news.example answered with a web page in place of a feed')
    })

    it('asks a page that was not asked as a feed for no such thing', async () => {
      const transport = transportAt('main', [ok(PAGE)])
      candidates = [transport]

      const answer = await send(door(), { spec: { ...SPEC, feed: false } })

      expect(answer.body).toBe(PAGE)
      expect(transport.sentAt).toHaveLength(1)
    })
  })

  describe('after an answer that is true', () => {
    it('counts a feed with no items and does not try again', async () => {
      const transport = transportAt('main', [ok(EMPTY_FEED)])
      candidates = [transport]

      const answer = await send(door())

      expect(answer.body).toBe(EMPTY_FEED)
      expect(transport.sentAt).toHaveLength(1)
      expect(events).toEqual([
        { source: 'example.com', address: 'main', outcome: 'answered', waitedMs: 0, empty: true }
      ])
    })
  })

  describe('after a site said no', () => {
    it.each([401, 403, 404, 451, 400, 410])('makes no second try after a %i, with five tries', async (status) => {
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(status)])
      candidates = [transport]

      await expect(send(door())).rejects.toMatchObject({ status })

      expect(transport.sentAt).toHaveLength(1)
      expect(slept).toEqual([])
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBe(0)
    })

    it('makes no second try after a guard refused', async () => {
      const transport = transportAt('main', [new DataRequestRefused('forbidden-address', 'news.example')])
      candidates = [transport]

      await expect(send(door())).rejects.toBeInstanceOf(DataRequestRefused)

      expect(transport.sentAt).toHaveLength(1)
    })
  })

  describe('a user’s POST', () => {
    it('is tried only once, since it may do something twice, but a refusal of the site still pauses the source', async () => {
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(500), ok()])
      candidates = [transport]
      const post: DataRequestSpec = { method: 'POST', url: 'https://api.example/q', headers: {}, body: {} }

      await expect(send(door(), { spec: post })).rejects.toMatchObject({ status: 500 })
      expect(transport.sentAt).toHaveLength(1)

      candidates = [transportAt('main', [failed(429), ok()])]
      await expect(send(door(), { spec: post })).rejects.toMatchObject({ status: 429 })
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBeGreaterThan(now)
    })
  })

  describe('the service’s own POST, a search (28.3)', () => {
    const search: DataRequestSpec = {
      method: 'POST',
      url: 'https://api.example/search',
      headers: { authorization: 'Bearer k' },
      body: { query: 'q' },
      own: true
    }

    it('is tried again as a GET is, since it reads and changes nothing, and a user’s POST of the same shape is not', async () => {
      const transport = transportAt('main', [failed(503), ok('{}')])
      candidates = [transport]

      const answer = await send(door(), { spec: search })

      expect(answer.body).toBe('{}')
      expect(transport.sentAt).toHaveLength(2)

      const users = transportAt('main', [failed(503), ok('{}')])
      candidates = [users]
      await expect(send(door(), { spec: { ...search, own: undefined } })).rejects.toMatchObject({ status: 503 })
      expect(users.sentAt).toHaveLength(1)
    })

    it('never tries a key that is spent (432) or refused (401) again', async () => {
      for (const status of [401, 432, 433]) {
        const transport = transportAt('main', [failed(status), ok('{}')])
        candidates = [transport]
        await expect(send(door(), { spec: search })).rejects.toMatchObject({ status })
        expect(transport.sentAt).toHaveLength(1)
      }
      expect(slept).toEqual([])
    })
  })

  describe('a request that a person waits for (28.3)', () => {
    it('is tried once whatever its source allows, and its source is paused all the same when the site refused it', async () => {
      limit = { ...NO_LIMIT, tries: 5 }
      const transport = transportAt('main', [failed(429), ok()])
      candidates = [transport]

      await expect(
        door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC, maxTries: 1 })
      ).rejects.toMatchObject({
        status: 429
      })

      expect(transport.sentAt).toHaveLength(1)
      expect(await turns.pausedUntil({ source: 'example.com', key: '' }, 'main', now)).toBeGreaterThan(now)
    })
  })

  describe('the tallies of the hosts of a run’s feeds (28.3)', () => {
    it('add up to the run’s tally, which ends nothing, while each host keeps its ten minutes', async () => {
      const total = new OutsideTally('feeds', Number.POSITIVE_INFINITY)
      const first = new OutsideTally('first.example', 10 * 60 * 1000, undefined, total)
      const second = new OutsideTally('second.example', 10 * 60 * 1000, undefined, total)
      candidates = [transportAt('main', [failed(429), ok()])]
      await send(door(), { tally: first })
      candidates = [transportAt('main', [failed(500), ok()])]
      await send(door(), { tally: second })

      expect(total.refused).toBe(1)
      expect(total.triedAgain).toBe(2)
      expect(total.waitedMs).toBe(first.waitedMs + second.waitedMs)
      expect(total.exhausted).toBe(false)
      expect(first.exhausted).toBe(false)
    })
  })

  describe('the bodies of the feeds read at once (28.3)', () => {
    it('are no more than the bound, whatever many are asked together, and each is answered, a failed one included, and the bound is free again', async () => {
      let inside = 0
      let most = 0
      const slow: OutsideTransport = {
        address: 'main',
        fetch: async (spec) => {
          inside += 1
          most = Math.max(most, inside)
          await new Promise((resolve) => setImmediate(resolve))
          inside -= 1
          if (spec.url.endsWith('/bad')) throw failed(404)
          return { status: 200, contentType: 'application/rss+xml', body: FEED }
        }
      }
      candidates = [slow]
      const bounded = new OutsideDoor({
        limits: { limitOf: () => Promise.resolve(limit) },
        turns,
        choice: { candidatesOf: () => candidates },
        observer,
        now: () => now,
        sleep: () => Promise.resolve(),
        feedsAtOnce: 3
      })
      const url = (name: string): DataRequestSpec => ({ ...SPEC, url: `https://news.example/${name}` })

      const results = await Promise.allSettled([
        ...Array.from({ length: 10 }, (_, index) => send(bounded, { spec: url(String(index)) })),
        send(bounded, { spec: url('bad') })
      ])

      expect(most).toBe(3)
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(10)
      expect(results[10]?.status).toBe('rejected')
      // A request that is no feed is not held back by it
      candidates = [transportAt('main', [ok('{}')])]
      await expect(send(bounded, { spec: { ...SPEC, feed: undefined } })).resolves.toMatchObject({ body: '{}' })
    })
  })

  describe('with a fetching server (28.4)', () => {
    const unavailable = (): Error => new TransportUnavailable('far', 'it does not answer')

    it('does not count a server that could not take the request as a try, and asks for another turn at another server', async () => {
      limit = { ...NO_LIMIT, tries: 1 }
      const down = transportAt('far', [unavailable()])
      const near = transportAt('main', [ok()])
      let asked = 0
      const changing = new OutsideDoor({
        limits: { limitOf: () => Promise.resolve(limit) },
        turns,
        choice: { candidatesOf: () => (++asked === 1 ? [down] : [near]) },
        observer,
        now: () => now,
        sleep: (ms) => {
          now += ms
          return Promise.resolve()
        }
      })

      const answer = await send(changing)

      expect(answer.body).toBe(FEED)
      expect(down.sentAt).toHaveLength(1)
      expect(near.sentAt).toHaveLength(1)
      // One try: the first never was one
      expect(events).toEqual([{ source: 'example.com', address: 'main', outcome: 'answered', waitedMs: 0 }])
    })

    it('finishes a request that was sent once at the server that sent it, though it is gone when the try again comes: the failure that stands is the first', async () => {
      const first = new DataRequestFailed('far: socket hang up')
      const gone = transportAt('far', [first, unavailable()])
      const other = transportAt('main', [ok()])
      candidates = [gone]
      const changing = new OutsideDoor({
        limits: { limitOf: () => Promise.resolve(limit) },
        turns,
        choice: { candidatesOf: () => (gone.sentAt.length === 0 ? [gone] : [other]) },
        observer,
        now: () => now,
        sleep: (ms) => {
          now += ms
          return Promise.resolve()
        }
      })

      await expect(send(changing)).rejects.toBe(first)

      expect(other.sentAt).toHaveLength(0)
      expect(gone.sentAt).toHaveLength(3)
    })
  })

  describe('with turns', () => {
    it('does not count the wait for a turn in the waits of the run, nor ends anything by it', async () => {
      limit = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }
      const tally = new OutsideTally('example.com')
      candidates = [transportAt('main', [ok()])]
      const sent = door()

      for (let request = 0; request < 30; request += 1) await send(sent, { tally })

      // Thirty requests in a line of 2.5 seconds each wait more than a minute, and none of it is the run's patience
      expect(slept.reduce((sum, ms) => sum + ms, 0)).toBeGreaterThan(60_000)
      expect(tally).toMatchObject({ waitedMs: 0, exhausted: false, triedAgain: 0 })
    })

    it('leaves a request whose turn does not come after a refusal with the refusal, not the lack of a turn', async () => {
      limit = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }
      candidates = [transportAt('main', [failed(429), ok()])]

      // The pause of 30 seconds is longer than the 10 seconds that this request may wait for its turn
      await expect(send(door(), { source: GOOGLE_NEWS_SOURCE, maxWaitMs: 10_000 })).rejects.toMatchObject({
        status: 429
      })
      expect(events.at(-1)).toMatchObject({ outcome: 'failed', status: 429 })
    })

    it('has no turn of a request that no server may fetch', async () => {
      candidates = []

      await expect(send(door())).rejects.toBeInstanceOf(OutsideNoTurn)
    })
  })

  it('draws the waits of a refusal within a tenth by the chance it has, never the named one', async () => {
    candidates = [transportAt('main', [failed(429), ok()])]
    await send(door(() => 0))
    expect(candidates[0] && (candidates[0] as ReturnType<typeof transportAt>).sentAt[1]).toBe(10_027_000)

    candidates = [transportAt('main', [failed(429, 40_000), ok()])]
    turns = new InMemoryTurns()
    now = 10_000_000
    await send(door(() => 0))
    expect((candidates[0] as ReturnType<typeof transportAt>).sentAt[1]).toBe(10_040_000)
  })
})
