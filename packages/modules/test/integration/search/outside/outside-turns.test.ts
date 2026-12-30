import { randomUUID } from 'node:crypto'
import { BEHIND_POLL_MS, TICKET_STALE_MS } from '@quaerentor/kernel'
import type { Turns, TurnAnswer, TurnAsk, TurnsOverview, TurnTicket } from '@quaerentor/kernel'
import { NO_LIMIT, type SourceLimit } from '../../../../src/search/domain/outside-limit.js'
import { InMemoryTurns, RedisTurns } from '../../../../src/queue/index.js'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

interface Adapter {
  readonly name: string
  /** Two processes: two turns that share what a test keeps in `share`. */
  make(share: string): { first: Turns; second: Turns; close(): Promise<void> }
}

const adapters: Adapter[] = [
  {
    name: 'InMemoryTurns',
    make: () => {
      const one = new InMemoryTurns()
      return { first: one, second: one, close: () => Promise.resolve() }
    }
  },
  {
    name: 'RedisTurns, two connections',
    make: (share) => {
      const prefix = `test-${process.env['JEST_WORKER_ID'] ?? '1'}-${share}`
      const first = new RedisTurns(process.env['TEST_REDIS_URL'] ?? '', prefix)
      const second = new RedisTurns(process.env['TEST_REDIS_URL'] ?? '', prefix)
      return { first, second, close: async () => Promise.all([first.close(), second.close()]).then(() => undefined) }
    }
  }
]

describe.each(adapters)('the turns of the outside sources: $name', (adapter) => {
  let turns: { first: Turns; second: Turns; close(): Promise<void> }
  let t0: number

  beforeEach(() => {
    turns = adapter.make(randomUUID())
    t0 = 10_000_000
  })

  afterEach(async () => {
    await turns.close()
  })

  const ask = (overrides: Partial<TurnAsk> & { ticket: string }): TurnAsk => ({
    source: 'google-news',
    key: '',
    addresses: ['main'],
    limit: NO_LIMIT,
    pauseMs: 0,
    pauseCapMs: HOUR,
    now: t0,
    holdMs: 60 * SECOND,
    ...overrides
  })
  const limit = (parts: Partial<SourceLimit>): SourceLimit => ({ ...NO_LIMIT, ...parts })
  const granted = (answer: TurnAnswer): boolean => answer.granted
  const retryOf = (answer: TurnAnswer): number => (answer.granted ? -1 : answer.retryInMs)

  it('keeps the pause between two requests, which the one that is granted sets for the next', async () => {
    const pause = limit({ pause: { fromMs: 2000, toMs: 3000 } })

    expect(await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 2500 }))).toEqual({
      granted: true,
      address: 'main'
    })
    const early = await turns.second.take(ask({ ticket: 'b', limit: pause, pauseMs: 2100, now: t0 + 1000 }))
    expect(early).toEqual({ granted: false, retryInMs: 1500 })

    expect(granted(await turns.second.take(ask({ ticket: 'b', limit: pause, pauseMs: 2100, now: t0 + 2499 })))).toBe(
      false
    )
    expect(granted(await turns.second.take(ask({ ticket: 'b', limit: pause, pauseMs: 2100, now: t0 + 2500 })))).toBe(
      true
    )
    // The pause drawn for b, 2100, now holds the next one
    expect(retryOf(await turns.first.take(ask({ ticket: 'c', limit: pause, pauseMs: 2000, now: t0 + 3000 })))).toBe(
      1600
    )
  })

  it('never lets two processes that ask at the same moment both have the turn', async () => {
    const pause = limit({ pause: { fromMs: 2000, toMs: 2000 } })

    const answers = await Promise.all(
      Array.from({ length: 12 }, (_unused, index) =>
        (index % 2 === 0 ? turns.first : turns.second).take(
          ask({ ticket: `t${String(index)}`, limit: pause, pauseMs: 2000 })
        )
      )
    )

    expect(answers.filter(granted)).toHaveLength(1)
  })

  it('lets a request go with no pause at once when the pause drawn is none, and counts the number in a minute', async () => {
    const perMinute = limit({ perMinute: 3 })
    const first = await Promise.all(
      ['a', 'b', 'c'].map((ticket, index) =>
        turns.first.take(ask({ ticket, limit: perMinute, now: t0 + index * 1000 }))
      )
    )
    expect(first.every(granted)).toBe(true)

    // The fourth waits until the first has left the minute: 60 s after t0, from t0 + 5 s
    expect(await turns.second.take(ask({ ticket: 'd', limit: perMinute, now: t0 + 5000 }))).toEqual({
      granted: false,
      retryInMs: 55_000
    })
    expect(granted(await turns.second.take(ask({ ticket: 'd', limit: perMinute, now: t0 + MINUTE - 1 })))).toBe(false)
    expect(granted(await turns.second.take(ask({ ticket: 'd', limit: perMinute, now: t0 + MINUTE })))).toBe(true)
    // The grants of the last minute are those of 1 s, 2 s and now
    expect(retryOf(await turns.first.take(ask({ ticket: 'e', limit: perMinute, now: t0 + MINUTE + 1 })))).toBe(1000 - 1)
  })

  it('counts the number in an hour as it counts that in a minute', async () => {
    const perHour = limit({ perHour: 2 })
    await turns.first.take(ask({ ticket: 'a', limit: perHour }))
    await turns.first.take(ask({ ticket: 'b', limit: perHour, now: t0 + 10 * MINUTE }))

    expect(await turns.second.take(ask({ ticket: 'c', limit: perHour, now: t0 + 20 * MINUTE }))).toEqual({
      granted: false,
      retryInMs: 40 * MINUTE
    })
    expect(granted(await turns.second.take(ask({ ticket: 'c', limit: perHour, now: t0 + HOUR })))).toBe(true)
  })

  it('holds a request among those on their way until it is given back, and forgets one that never is after its hold', async () => {
    const atOnce = limit({ atOnce: 2 })
    const ticket = (name: string): TurnTicket => ({ source: 'google-news', key: '', ticket: name })
    await turns.first.take(ask({ ticket: 'a', limit: atOnce }))
    await turns.second.take(ask({ ticket: 'b', limit: atOnce }))

    expect(retryOf(await turns.first.take(ask({ ticket: 'c', limit: atOnce })))).toBe(50)
    await turns.second.release(ticket('a'), 'main')
    expect(granted(await turns.first.take(ask({ ticket: 'c', limit: atOnce })))).toBe(true)

    // b and c are on their way; d waits, and the hold of b runs out
    expect(granted(await turns.first.take(ask({ ticket: 'd', limit: atOnce, now: t0 + 59 * SECOND })))).toBe(false)
    expect(granted(await turns.first.take(ask({ ticket: 'd', limit: atOnce, now: t0 + 60 * SECOND })))).toBe(true)
  })

  it('serves the requests of a source in the order asked, and a request that is not first is told to ask again soon', async () => {
    const pause = limit({ pause: { fromMs: 1000, toMs: 1000 } })
    await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 1000 }))
    // b and c wait; b asked first
    await turns.first.take(ask({ ticket: 'b', limit: pause, pauseMs: 1000, now: t0 + 10 }))
    expect(await turns.second.take(ask({ ticket: 'c', limit: pause, pauseMs: 1000, now: t0 + 20 }))).toEqual({
      granted: false,
      retryInMs: BEHIND_POLL_MS
    })

    // The pause is over: c asks first, but b is before it
    expect(await turns.second.take(ask({ ticket: 'c', limit: pause, pauseMs: 1000, now: t0 + 1000 }))).toEqual({
      granted: false,
      retryInMs: BEHIND_POLL_MS
    })
    expect(granted(await turns.first.take(ask({ ticket: 'b', limit: pause, pauseMs: 1000, now: t0 + 1000 })))).toBe(
      true
    )
    expect(granted(await turns.second.take(ask({ ticket: 'c', limit: pause, pauseMs: 1000, now: t0 + 2000 })))).toBe(
      true
    )
  })

  it('lets a ticket that leaves the line, and one that has not asked for a while, be passed', async () => {
    const pause = limit({ pause: { fromMs: 1000, toMs: 1000 } })
    await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 1000 }))
    await turns.first.take(ask({ ticket: 'b', limit: pause, pauseMs: 1000, now: t0 + 10 }))
    await turns.first.take(ask({ ticket: 'c', limit: pause, pauseMs: 1000, now: t0 + 11 }))
    await turns.first.take(ask({ ticket: 'd', limit: pause, pauseMs: 1000, now: t0 + 12 }))

    // b gives up; c is dead (a process that stopped); d asks long after c did
    await turns.second.leave({ source: 'google-news', key: '', ticket: 'b' })
    const later = t0 + 12 + TICKET_STALE_MS
    expect(granted(await turns.second.take(ask({ ticket: 'd', limit: pause, pauseMs: 1000, now: later })))).toBe(true)
  })

  it('counts each source, each public address and each key apart, and gives the turn to the first address that is free', async () => {
    const pause = limit({ pause: { fromMs: 1000, toMs: 1000 } })
    await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 1000 }))

    // Another source, another key and another address each have their own pause
    expect(granted(await turns.first.take(ask({ ticket: 'b', source: 'tavily', limit: pause, pauseMs: 1000 })))).toBe(
      true
    )
    expect(granted(await turns.first.take(ask({ ticket: 'c', key: 'k1', limit: pause, pauseMs: 1000 })))).toBe(true)
    expect(granted(await turns.first.take(ask({ ticket: 'd', key: 'k1', limit: pause, pauseMs: 1000 })))).toBe(false)
    await turns.first.leave({ source: 'google-news', key: 'k1', ticket: 'd' })
    expect(await turns.first.take(ask({ ticket: 'e', addresses: ['elsewhere'], limit: pause, pauseMs: 1000 }))).toEqual(
      {
        granted: true,
        address: 'elsewhere'
      }
    )
    // Two addresses, the first is busy: the second takes it
    expect(
      await turns.first.take(ask({ ticket: 'f', key: 'k1', addresses: ['main', 'third'], limit: pause, pauseMs: 1000 }))
    ).toEqual({
      granted: true,
      address: 'third'
    })
  })

  it('keeps a line for each key: a key whose limit is used up holds back no other key', async () => {
    const perHour = limit({ perHour: 1 })
    await turns.first.take(ask({ ticket: 'a', key: 'k1', limit: perHour }))
    // k1 is used up and its ticket waits first in its line; k2 asks after it and is granted all the same
    expect(granted(await turns.first.take(ask({ ticket: 'b', key: 'k1', limit: perHour, now: t0 + 1 })))).toBe(false)
    expect(granted(await turns.second.take(ask({ ticket: 'c', key: 'k2', limit: perHour, now: t0 + 2 })))).toBe(true)
    await turns.first.leave({ source: 'google-news', key: 'k1', ticket: 'b' })
    // The ticket that left is no longer in the line of k1: the next one is first
    expect(retryOf(await turns.second.take(ask({ ticket: 'd', key: 'k1', limit: perHour, now: t0 + 3 })))).toBe(
      HOUR - 3
    )
  })

  it('cuts a pause that an earlier request set to the longest that the limit allows now, so that lowering a limit works from the next ask', async () => {
    const long = limit({ pause: { fromMs: HOUR, toMs: HOUR } })
    await turns.first.take(ask({ ticket: 'a', limit: long, pauseMs: HOUR }))

    expect(retryOf(await turns.second.take(ask({ ticket: 'b', limit: long, pauseMs: HOUR, now: t0 + SECOND })))).toBe(
      HOUR - SECOND
    )
    const lowered = limit({ pause: { fromMs: 2000, toMs: 2000 } })
    expect(
      retryOf(
        await turns.second.take(ask({ ticket: 'b', limit: lowered, pauseMs: 2000, pauseCapMs: 2000, now: t0 + SECOND }))
      )
    ).toBe(2000)
    // With no pause in the limit any more, an earlier one holds nothing
    expect(
      granted(
        await turns.second.take(ask({ ticket: 'b', limit: limit({ perMinute: 5 }), pauseCapMs: 0, now: t0 + SECOND }))
      )
    ).toBe(true)
  })

  it('counts a source whose name holds the separators of a key as its own', async () => {
    const pause = limit({ pause: { fromMs: 1000, toMs: 1000 } })
    await turns.first.take(ask({ ticket: 'a', source: 'a:b', addresses: ['c'], limit: pause, pauseMs: 1000 }))

    expect(
      granted(
        await turns.first.take(ask({ ticket: 'b', source: 'a', addresses: ['b:c'], limit: pause, pauseMs: 1000 }))
      )
    ).toBe(true)
  })

  describe('the pause that a refusal of a site sets (28.2)', () => {
    const source = { source: 'google-news', key: '' }

    it('holds back every ask for the source at that address, for every process, and not for another address', async () => {
      await turns.first.pause(source, 'main', t0 + 30_000)

      expect(await turns.second.pausedUntil(source, 'main', t0)).toBe(t0 + 30_000)
      expect(await turns.second.pausedUntil(source, 'other', t0)).toBe(0)
      expect(retryOf(await turns.second.take(ask({ ticket: 'a', now: t0 + 5000 })))).toBe(25_000)
      expect(granted(await turns.second.take(ask({ ticket: 'a', now: t0 + 29_999 })))).toBe(false)
      expect(granted(await turns.second.take(ask({ ticket: 'a', now: t0 + 30_000 })))).toBe(true)
    })

    it('holds back a source with no limit at all as well, and a limit’s own pause never cuts it', async () => {
      const short = limit({ pause: { fromMs: 2000, toMs: 3000 } })
      await turns.first.pause(source, 'main', t0 + 480_000)

      // The pause that a limit allows is capped at 3 seconds; a refusal's is not
      expect(retryOf(await turns.second.take(ask({ ticket: 'a', limit: short, pauseCapMs: 3000, now: t0 })))).toBe(
        480_000
      )
      expect(retryOf(await turns.second.take(ask({ ticket: 'a', limit: NO_LIMIT, pauseCapMs: 0, now: t0 })))).toBe(
        480_000
      )
    })

    it('goes to the free address of two when one is paused', async () => {
      await turns.first.pause(source, 'main', t0 + 30_000)

      expect(await turns.second.take(ask({ ticket: 'a', addresses: ['main', 'spare'], now: t0 }))).toEqual({
        granted: true,
        address: 'spare'
      })
    })

    it('keeps the longer of two pauses, whichever comes last', async () => {
      await turns.first.pause(source, 'main', t0 + 120_000)
      await turns.second.pause(source, 'main', t0 + 30_000)

      expect(await turns.first.pausedUntil(source, 'main', t0)).toBe(t0 + 120_000)
    })

    it('says none once it has passed, and counts a key’s pause apart from another key’s', async () => {
      await turns.first.pause({ source: 'tavily', key: 'a' }, 'main', t0 + 1000)

      expect(await turns.second.pausedUntil({ source: 'tavily', key: 'a' }, 'main', t0 + 1000)).toBe(0)
      expect(await turns.second.pausedUntil({ source: 'tavily', key: 'b' }, 'main', t0)).toBe(0)
      expect(await turns.second.pausedUntil({ source: 'tavily', key: 'a' }, 'main', t0)).toBe(t0 + 1000)
    })

    it('says none for a source that was never refused', async () => {
      expect(await turns.first.pausedUntil(source, 'main', t0)).toBe(0)
    })
  })

  describe('the overview for the page of the admins (28.5)', () => {
    const overview = (side: Turns): TurnsOverview => side as unknown as TurnsOverview
    const pause = limit({ pause: { fromMs: 60_000, toMs: 60_000 } })

    it('counts what waits at each source, whatever its key, and for how long the longest has waited', async () => {
      await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 60_000 }))
      // b and c wait behind the pause of a; d waits at another source, e at the same one with another key
      await turns.second.take(ask({ ticket: 'b', limit: pause, pauseMs: 60_000, now: t0 + 1000 }))
      await turns.first.take(ask({ ticket: 'c', limit: pause, pauseMs: 60_000, now: t0 + 4000 }))
      await turns.first.take(ask({ ticket: 'b', limit: pause, pauseMs: 60_000, now: t0 + 6000 }))
      await turns.first.take(ask({ ticket: 'd', source: 'feeds.example', limit: pause, now: t0 + 6000 }))
      await turns.first.take(ask({ ticket: 'e', key: 'k', limit: pause, pauseMs: 60_000, now: t0 + 6000 }))
      await turns.first.take(ask({ ticket: 'e', key: 'k', limit: pause, pauseMs: 60_000, now: t0 + 7000 }))

      const seen = await overview(turns.second).overview(t0 + 8000)

      // a was granted and is no longer waiting; b and c wait at the line of no key, e at the line of key k
      expect(seen.get('google-news')?.waiting).toEqual({ count: 3, longestMs: 7000 })
      expect(seen.get('feeds.example')?.waiting.count ?? 0).toBe(0)
    })

    it('forgets a ticket that has not asked for a while, and one that left the line', async () => {
      await turns.first.take(ask({ ticket: 'a', limit: pause, pauseMs: 60_000 }))
      await turns.first.take(ask({ ticket: 'b', limit: pause, pauseMs: 60_000, now: t0 + 1000 }))
      await turns.first.take(ask({ ticket: 'c', limit: pause, pauseMs: 60_000, now: t0 + 1000 }))
      await turns.first.leave({ source: 'google-news', key: '', ticket: 'c' })

      expect((await overview(turns.second).overview(t0 + 2000)).get('google-news')?.waiting.count).toBe(1)
      expect(
        (await overview(turns.second).overview(t0 + 1000 + TICKET_STALE_MS + 1)).get('google-news')?.waiting
      ).toEqual({
        count: 0,
        longestMs: 0
      })
    })

    it('lists the pauses that refusals set, with their address and key, and none that has ended', async () => {
      await turns.first.pause({ source: 'google-news', key: '' }, 'main', t0 + 30_000)
      await turns.first.pause({ source: 'google-news', key: '' }, 'spare', t0 + 5000)
      await turns.first.pause({ source: 'tavily', key: 'a b' }, 'main', t0 + 40_000)

      const seen = await overview(turns.second).overview(t0 + 10_000)

      expect(seen.get('google-news')?.pauses).toEqual([{ address: 'main', key: '', untilMs: t0 + 30_000 }])
      expect(seen.get('tavily')?.pauses).toEqual([{ address: 'main', key: 'a b', untilMs: t0 + 40_000 }])
    })

    it('ends every pause of one source for every process at once, and no other source’s', async () => {
      await turns.first.pause({ source: 'google-news', key: '' }, 'main', Date.now() + 600_000)
      await turns.first.pause({ source: 'google-news', key: 'k' }, 'spare', Date.now() + 600_000)
      await turns.first.pause({ source: 'tavily', key: '' }, 'main', Date.now() + 600_000)

      expect(await overview(turns.second).endPauses('google-news')).toBe(2)

      expect(await turns.first.pausedUntil({ source: 'google-news', key: '' }, 'main', Date.now())).toBe(0)
      expect(await turns.first.pausedUntil({ source: 'google-news', key: 'k' }, 'spare', Date.now())).toBe(0)
      expect(await turns.first.pausedUntil({ source: 'tavily', key: '' }, 'main', Date.now())).toBeGreaterThan(0)
      expect(await overview(turns.second).endPauses('google-news')).toBe(0)
    })

    it('lets the next request go once a pause is ended', async () => {
      await turns.first.pause({ source: 'google-news', key: '' }, 'main', t0 + 120_000)
      expect(granted(await turns.first.take(ask({ ticket: 'a', now: t0 })))).toBe(false)

      await overview(turns.second).endPauses('google-news')

      expect(granted(await turns.first.take(ask({ ticket: 'a', now: t0 })))).toBe(true)
    })
  })
})
