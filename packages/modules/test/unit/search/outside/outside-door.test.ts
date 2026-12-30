import type { DataRequestSpec } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed, DataRequestRefused } from '../../../../src/search/application/guarded-fetcher.js'
import {
  type OutsideEvent,
  OutsideDoor,
  OutsideNoTurn,
  type OutsideObserver
} from '../../../../src/search/application/outside-door.js'
import type { OutsideTransport } from '../../../../src/search/application/outside-transport.js'
import type { TurnAnswer, TurnAsk, Turns, TurnTicket } from '@quaerentor/kernel'
import { NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'

/** A feed with one item, so that what the door reads of an answer that was asked as a feed finds one. */
const feedFrom = (address: string): string =>
  `<rss><channel><item><title>from ${address}</title></item></channel></rss>`

const SPEC: DataRequestSpec = { method: 'GET', url: 'https://news.example/rss', headers: {}, feed: true }

/** Turns that say what a test tells them to, and remember each ask. */
class ScriptedTurns implements Turns {
  readonly asks: TurnAsk[] = []
  readonly released: string[] = []
  readonly left: string[] = []
  answers: TurnAnswer[] = []
  /** Until when a refusal pauses each address: a pause holds back the asks for a turn at it, as the shared turns do. */
  readonly paused = new Map<string, number>()
  readonly pauses: { address: string; until: number }[] = []
  pausedReads = 0

  pause(_ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, until: number): Promise<void> {
    this.pauses.push({ address, until })
    this.paused.set(address, Math.max(until, this.paused.get(address) ?? 0))
    return Promise.resolve()
  }

  pausedUntil(_ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    this.pausedReads += 1
    const until = this.paused.get(address) ?? 0
    return Promise.resolve(until > now ? until : 0)
  }

  take(ask: TurnAsk): Promise<TurnAnswer> {
    this.asks.push(ask)
    const halted = Math.min(...ask.addresses.map((address) => this.paused.get(address) ?? 0))
    if (halted > ask.now) return Promise.resolve({ granted: false, retryInMs: halted - ask.now })
    return Promise.resolve(this.answers.shift() ?? { granted: true, address: ask.addresses[0] as string })
  }

  release({ ticket }: TurnTicket, address: string): Promise<void> {
    this.released.push(`${ticket}@${address}`)
    return Promise.resolve()
  }

  leave({ ticket }: TurnTicket): Promise<void> {
    this.left.push(ticket)
    return Promise.resolve()
  }
}

const transportAt = (
  address: string,
  answer: () => Promise<unknown> = () => Promise.resolve(undefined)
): OutsideTransport & { sent: DataRequestSpec[] } => {
  const sent: DataRequestSpec[] = []
  return {
    address,
    sent,
    fetch: async (spec) => {
      sent.push(spec)
      await answer()
      return { status: 200, contentType: 'text/xml', body: feedFrom(address) }
    }
  }
}

describe('the door of the outside sources', () => {
  let turns: ScriptedTurns
  let limit: SourceLimit
  let candidates: OutsideTransport[]
  let now: number
  const slept: number[] = []
  const events: OutsideEvent[] = []
  const observer: OutsideObserver = { observe: (event) => events.push(event), leftOut: () => undefined }
  let limitsAsked: string[]

  const door = (chance = () => 0.5): OutsideDoor =>
    new OutsideDoor({
      limits: {
        limitOf: (source) => {
          limitsAsked.push(source)
          return Promise.resolve(limit)
        }
      },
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
      })()
    })

  beforeEach(() => {
    turns = new ScriptedTurns()
    limit = NO_LIMIT
    candidates = [transportAt('main')]
    now = 5_000_000
    slept.length = 0
    events.length = 0
    limitsAsked = []
  })

  it('sends a request of a source with no limit at once: no ask for a turn, no wait', async () => {
    const answer = await door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })

    expect(answer.body).toBe(feedFrom('main'))
    expect(turns.asks).toEqual([])
    expect(turns.released).toEqual([])
    expect(slept).toEqual([])
    expect(events).toEqual([{ source: 'example.com', address: 'main', outcome: 'answered', waitedMs: 0 }])
  })

  it('sends a thousand requests of a source with no limit with no ask and no wait', async () => {
    const sent = door()
    await Promise.all(
      Array.from({ length: 1000 }, () => sent.send({ source: 'example.com', maxWaitMs: 1, spec: SPEC }))
    )

    expect(turns.asks).toHaveLength(0)
    expect(slept).toEqual([])
  })

  it('asks for a turn of a source with a limit, draws the pause within its range, and gives the turn back when the request is done', async () => {
    limit = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }

    await door(() => 0.25).send({ source: 'google-news', maxWaitMs: 1000, spec: SPEC })

    expect(turns.asks).toHaveLength(1)
    expect(turns.asks[0]).toMatchObject({
      source: 'google-news',
      key: '',
      addresses: ['main'],
      limit,
      pauseMs: 2250,
      pauseCapMs: 3000,
      now
    })
    expect(turns.released).toEqual(['ticket-1@main'])
    expect(turns.left).toEqual([])
  })

  it.each([
    ['the start of the range', 0, 2000],
    ['the end of the range', 0.9999999, 3000]
  ])('draws %s when the chance is at its lowest and highest', async (_end, chance, pause) => {
    limit = { ...NO_LIMIT, pause: { fromMs: 2000, toMs: 3000 } }

    await door(() => chance).send({ source: 'google-news', maxWaitMs: 1000, spec: SPEC })

    expect(turns.asks[0]?.pauseMs).toBe(pause)
  })

  it('asks again after the time it is told while its turn does not come, and gives it back when the request fails or is refused', async () => {
    limit = { ...NO_LIMIT, atOnce: 1, tries: 1 }
    turns.answers = [
      { granted: false, retryInMs: 300 },
      { granted: false, retryInMs: 5000 },
      { granted: true, address: 'main' }
    ]
    candidates = [transportAt('main', () => Promise.reject(new DataRequestFailed('main answered 503', 503, 7000)))]

    await expect(door().send({ source: 'example.com', maxWaitMs: 60_000, spec: SPEC })).rejects.toMatchObject({
      status: 503,
      retryAfterMs: 7000
    })

    // A wait longer than a second is cut to a second, so that a ticket is asked for often enough to be seen alive
    expect(slept).toEqual([300, 1000])
    expect(turns.released).toEqual(['ticket-1@main'])
    expect(events).toEqual([
      { source: 'example.com', address: 'main', outcome: 'failed', status: 503, waitedMs: 1300, refusals: 1 }
    ])

    // The refusal of the first request paused the source for the time the site named: that is over for the second
    turns.paused.clear()
    candidates = [transportAt('main', () => Promise.reject(new DataRequestRefused('forbidden-address', 'example.com')))]
    await expect(door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })).rejects.toThrow(
      DataRequestRefused
    )
    expect(turns.released).toHaveLength(2)
    expect(events.at(-1)?.outcome).toBe('refused')
  })

  it('gives no answer to a request whose turn does not come in the time it was given, and leaves the line', async () => {
    limit = { ...NO_LIMIT, perMinute: 1 }
    turns.answers = Array.from({ length: 10 }, () => ({ granted: false as const, retryInMs: 400 }))

    await expect(door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })).rejects.toThrow(OutsideNoTurn)

    expect(slept).toEqual([400, 400, 200])
    expect(turns.left).toEqual(['ticket-1'])
    expect(turns.released).toEqual([])
    expect(candidates[0]).toMatchObject({ sent: [] })
    expect(events).toEqual([{ source: 'example.com', address: '', outcome: 'no-turn', waitedMs: 1000 }])
  })

  it('gives no answer when no transport may fetch the source', async () => {
    candidates = []

    await expect(door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })).rejects.toMatchObject({
      name: 'OutsideNoTurn',
      reason: 'no server may fetch it'
    })
    expect(turns.left).toEqual([])
  })

  it('reads the limit again at each ask, and leaves the line when the limit is switched off while the request waits', async () => {
    limit = { ...NO_LIMIT, perMinute: 1 }
    turns.answers = [{ granted: false, retryInMs: 100 }]
    const sent = door()
    const pending = sent.send({ source: 'example.com', maxWaitMs: 60_000, spec: SPEC })
    // The sleep of the test runs when the ask is answered: the switch is made before the second read of the limit
    limit = NO_LIMIT

    await expect(pending).resolves.toMatchObject({ body: feedFrom('main') })
    expect(turns.left).toEqual(['ticket-1'])
    expect(turns.asks).toHaveLength(1)
    expect(limitsAsked).toEqual(['example.com', 'example.com'])
  })

  it('chooses the transport when the turn comes, from the candidates of that moment, by the address that the turns granted', async () => {
    limit = { ...NO_LIMIT, perMinute: 5 }
    const first = transportAt('first')
    const second = transportAt('second')
    candidates = [first, second]
    turns.answers = [{ granted: true, address: 'second' }]

    const answer = await door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })

    expect(answer.body).toBe(feedFrom('second'))
    expect(turns.asks[0]?.addresses).toEqual(['first', 'second'])
    expect(first.sent).toEqual([])
    expect(turns.released).toEqual(['ticket-1@second'])
  })

  it('uses the first candidate for a source with no limit', async () => {
    const first = transportAt('first')
    candidates = [first, transportAt('second')]
    await door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })
    expect(first.sent).toHaveLength(1)
  })

  it('gives no answer, and gives the turn back, when the turns grant an address that is no candidate', async () => {
    limit = { ...NO_LIMIT, perMinute: 5 }
    turns.answers = [{ granted: true, address: 'removed meanwhile' }]

    await expect(door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })).rejects.toThrow(OutsideNoTurn)
    expect(turns.released).toEqual(['ticket-1@removed meanwhile'])
  })

  it('tells how long a request waited for its turn, not how long its fetch took', async () => {
    limit = { ...NO_LIMIT, perMinute: 5 }
    turns.answers = [{ granted: false, retryInMs: 300 }]
    candidates = [
      {
        address: 'main',
        fetch: () => {
          now += 8000
          return Promise.resolve({ status: 200, contentType: 'text/xml', body: feedFrom('slow') })
        }
      }
    ]

    await door().send({ source: 'example.com', maxWaitMs: 60_000, spec: SPEC })
    expect(events[0]).toMatchObject({ outcome: 'answered', waitedMs: 300 })

    turns.answers = []
    limit = { ...limit, tries: 1 }
    candidates = [
      {
        address: 'main',
        fetch: () => {
          now += 8000
          return Promise.reject(new DataRequestFailed('slow and failed', 500))
        }
      }
    ]
    await expect(door().send({ source: 'example.com', maxWaitMs: 60_000, spec: SPEC })).rejects.toThrow(
      DataRequestFailed
    )
    expect(events[1]).toMatchObject({ outcome: 'failed', status: 500, waitedMs: 0 })
  })

  it('counts a source’s requests for each key by an id of the key, never by the key itself', async () => {
    limit = { ...NO_LIMIT, perMinute: 5 }
    const sent = door()

    await sent.requestsOf('tavily', 1000, 'tvly-a-secret-key').fetch(SPEC)
    await sent.requestsOf('tavily', 1000, 'tvly-another-key').fetch(SPEC)
    await sent.requestsOf('tavily', 1000).fetch(SPEC)

    const keys = turns.asks.map(({ key }) => key)
    expect(keys[0]).toMatch(/^[0-9a-f]{16}$/)
    expect(keys[1]).toMatch(/^[0-9a-f]{16}$/)
    expect(keys[0]).not.toBe(keys[1])
    expect(keys[2]).toBe('')
    expect(JSON.stringify(turns.asks)).not.toContain('tvly')
  })

  it('passes on a fault of the code as a failed request', async () => {
    candidates = [transportAt('main', () => Promise.reject(new TypeError('a fault of the code')))]

    await expect(door().send({ source: 'example.com', maxWaitMs: 1000, spec: SPEC })).rejects.toThrow(TypeError)
    expect(events[0]).toMatchObject({ outcome: 'failed' })
    expect(events[0]).not.toHaveProperty('status')
  })
})
