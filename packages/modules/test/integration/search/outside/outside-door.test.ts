import { jest } from '@jest/globals'
import { randomUUID } from 'node:crypto'
import { FailSafeTurns } from '../../../../src/search/application/fail-safe-turns.js'
import { OutsideDoor, type OutsideNoTurn, UNOBSERVED } from '../../../../src/search/application/outside-door.js'
import type { OutsideTransport } from '../../../../src/search/application/outside-transport.js'
import type { Turns, TurnAnswer, TurnAsk, TurnTicket } from '@quaerentor/kernel'
import { NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { InMemoryTurns, RedisTurns } from '../../../../src/queue/index.js'

const SPEC = { method: 'GET', url: 'https://news.example/rss', headers: {}, feed: true } as const
const redisUrl = process.env['TEST_REDIS_URL'] ?? ''

/** Counts the asks that reach the shared turns. */
class Counting implements Turns {
  asks = 0
  /** The reads of a refusal's pause that reached the shared turns. */
  reads = 0

  constructor(private readonly turns: Turns) {}

  take(ask: TurnAsk): Promise<TurnAnswer> {
    this.asks += 1
    return this.turns.take(ask)
  }

  release(ticket: TurnTicket, address: string): Promise<void> {
    return this.turns.release(ticket, address)
  }

  leave(ticket: TurnTicket): Promise<void> {
    return this.turns.leave(ticket)
  }

  pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    return this.turns.pause(ticket, address, untilMs)
  }

  pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    this.reads += 1
    return this.turns.pausedUntil(ticket, address, now)
  }
}

/**
 * Keeps the moment of each ask that was granted, as the door took it before it asked: the turns keep a pause from this moment, so that the asks of two grants are
 * apart by the pause at least. The moments at which the transports were started are later, each by the time that the answer took to come back, which a
 * loaded machine makes long and unlike from one request to the next (a pause of 100 ms was measured as 94 between two starts).
 */
class Granting implements Turns {
  constructor(
    private readonly turns: Turns,
    private readonly granted: { address: string; at: number }[]
  ) {}

  async take(ask: TurnAsk): Promise<TurnAnswer> {
    const answer = await this.turns.take(ask)
    if (answer.granted) this.granted.push({ address: answer.address, at: ask.now })
    return answer
  }

  release(ticket: TurnTicket, address: string): Promise<void> {
    return this.turns.release(ticket, address)
  }

  leave(ticket: TurnTicket): Promise<void> {
    return this.turns.leave(ticket)
  }

  pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    return this.turns.pause(ticket, address, untilMs)
  }

  pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    return this.turns.pausedUntil(ticket, address, now)
  }
}

describe('the door of the outside sources on a real Redis', () => {
  const log = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  let prefix: string
  const closers: (() => Promise<void>)[] = []
  /** The moments at which each address was asked, in order. */
  let starts: { address: string; at: number; order: number }[]
  /** The turns that were granted, with the moment each was asked for. */
  let granted: { address: string; at: number }[]
  let limit: SourceLimit

  const transportAt = (address: string, stay = 0): OutsideTransport => ({
    address,
    fetch: async () => {
      starts.push({ address, at: Date.now(), order: starts.length })
      if (stay > 0) await new Promise((resolve) => setTimeout(resolve, stay))
      return {
        status: 200,
        contentType: 'text/xml',
        body: `<rss><channel><item><title>${address}</title></item></channel></rss>`
      }
    }
  })

  /** A process of the service: a door of its own with its own connection to the shared turns. */
  const processOf = (transports: OutsideTransport[], turns?: Turns): OutsideDoor => {
    const shared = new RedisTurns(redisUrl, prefix)
    closers.push(() => shared.close())
    return new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(limit) },
      turns: new Granting(turns ?? shared, granted),
      choice: { candidatesOf: () => transports },
      observer: UNOBSERVED
    })
  }

  beforeEach(() => {
    prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-door-${randomUUID()}`
    starts = []
    granted = []
    limit = NO_LIMIT
  })

  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()))
  })

  it('keeps one pause between the requests of two processes that share a source, and serves them in the order asked', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 150, toMs: 150 } }
    const transports = [transportAt('main')]
    const one = processOf(transports)
    const other = processOf(transports)

    const answers = await Promise.all(
      [one, other, one, other, one, other].map(async (door, index) => {
        // Each request asks a little after the one before, so that the order asked is known
        await new Promise((resolve) => setTimeout(resolve, index * 10))
        return door.requestsOf('google-news', 30_000).fetch(SPEC)
      })
    )

    expect(answers).toHaveLength(6)
    expect(starts).toHaveLength(6)
    const gaps = starts.slice(1).map(({ at }, index) => at - (starts[index]?.at ?? 0))
    const grants = granted.slice(1).map(({ at }, index) => at - (granted[index]?.at ?? 0))
    expect(granted).toHaveLength(6)
    expect(Math.min(...grants)).toBeGreaterThanOrEqual(150)
    expect(Math.max(...gaps)).toBeLessThan(1000)
  })

  it('costs a source with no limit no call of Redis and no time, however many requests', async () => {
    const shared = new RedisTurns(redisUrl, prefix)
    closers.push(() => shared.close())
    const counting = new Counting(shared)
    const door = processOf([transportAt('main')], counting)

    const began = Date.now()
    await Promise.all(Array.from({ length: 200 }, () => door.requestsOf('example.com', 1000).fetch(SPEC)))

    expect(counting.asks).toBe(0)
    // A refusal's pause is read once for the requests that come together, and again a second later at the soonest
    expect(counting.reads).toBe(1)
    expect(starts).toHaveLength(200)
    expect(Date.now() - began).toBeLessThan(500)
  })

  it('counts two public addresses apart: two requests go at once, one by each, and a third waits for the pause', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 300, toMs: 300 } }
    const door = processOf([transportAt('first'), transportAt('second')])

    await Promise.all(Array.from({ length: 3 }, () => door.requestsOf('google-news', 30_000).fetch(SPEC)))

    expect(
      starts
        .map(({ address }) => address)
        .slice(0, 2)
        .sort()
    ).toEqual(['first', 'second'])
    // Asked at the moments that the door took: the two addresses go together, and the third waits for the pause of the first of them
    expect(granted).toHaveLength(3)
    const [one, two, three] = granted.map(({ at }) => at) as [number, number, number]
    expect(two - one).toBeLessThan(250)
    expect(three - Math.min(one, two)).toBeGreaterThanOrEqual(300)
  })

  it('holds back requests at once: no more are on their way than the limit says', async () => {
    limit = { ...NO_LIMIT, atOnce: 2 }
    let onTheirWay = 0
    let most = 0
    const door = processOf([
      {
        address: 'main',
        fetch: async () => {
          onTheirWay += 1
          most = Math.max(most, onTheirWay)
          await new Promise((resolve) => setTimeout(resolve, 60))
          onTheirWay -= 1
          return { status: 200, contentType: 'text/xml', body: '<rss><channel><item/></channel></rss>' }
        }
      }
    ])

    await Promise.all(Array.from({ length: 6 }, () => door.requestsOf('example.com', 30_000).fetch(SPEC)))

    expect(most).toBe(2)
  })

  it('gives no answer to a request that waits longer than it may, and does not hold the line for the ones behind it', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 600, toMs: 600 } }
    const door = processOf([transportAt('main')])
    await door.requestsOf('google-news', 5000).fetch(SPEC)

    const late = door.requestsOf('google-news', 100).fetch(SPEC)
    await expect(late).rejects.toMatchObject({ name: 'OutsideNoTurn' } satisfies Partial<OutsideNoTurn>)
    const next = Date.now()
    await door.requestsOf('google-news', 5000).fetch(SPEC)

    // The pause of the first request ends 600 ms after it began; the one that gave up took no turn and set no pause
    expect(Date.now() - next).toBeLessThan(600)
    expect(starts).toHaveLength(2)
  })

  describe('when Redis is away', () => {
    it('goes on with the pause of its own process, and says once that the turns are not shared', async () => {
      limit = { ...NO_LIMIT, pause: { fromMs: 100, toMs: 100 } }
      const away = new RedisTurns('redis://127.0.0.1:1', prefix)
      closers.push(() => away.close())
      const door = processOf([transportAt('main')], new FailSafeTurns(away, new InMemoryTurns(), log))

      await Promise.all(Array.from({ length: 3 }, () => door.requestsOf('google-news', 30_000).fetch(SPEC)))

      expect(starts).toHaveLength(3)
      const gaps = granted.slice(1).map(({ at }, index) => at - (granted[index]?.at ?? 0))
      expect(gaps).toHaveLength(2)
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100)
      expect(log.warn).toHaveBeenCalledTimes(1)
    })

    it('asks no more for a request with no limit than before: it goes at once', async () => {
      const away = new RedisTurns('redis://127.0.0.1:1', prefix)
      closers.push(() => away.close())
      const door = processOf([transportAt('main')], new FailSafeTurns(away, new InMemoryTurns(), log))

      await door.requestsOf('example.com', 1000).fetch(SPEC)

      expect(starts).toHaveLength(1)
    })
  })
})
