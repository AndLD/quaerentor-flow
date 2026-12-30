import { jest } from '@jest/globals'
import { FailSafeTurns, SHARED_TURNS_RETRY_MS } from '../../../../src/search/application/fail-safe-turns.js'
import type { TurnAnswer, TurnAsk, Turns, TurnTicket } from '@quaerentor/kernel'
import { NO_LIMIT } from '../../../../src/search/domain/outside-limit.js'

const ASK: TurnAsk = {
  source: 'example.com',
  key: '',
  ticket: 'a',
  addresses: ['main'],
  limit: { ...NO_LIMIT, perMinute: 1 },
  pauseMs: 0,
  pauseCapMs: 0,
  now: 0,
  holdMs: 1000
}
const TICKET: TurnTicket = { source: 'example.com', key: '', ticket: 'a' }

class Counted implements Turns {
  calls: string[] = []
  failing = false

  asked: TurnAsk[] = []
  onTake: () => void = () => undefined

  take(ask: TurnAsk): Promise<TurnAnswer> {
    this.calls.push('take')
    this.asked.push(ask)
    this.onTake()
    return this.failing ? Promise.reject(new Error('away')) : Promise.resolve({ granted: true, address: 'main' })
  }

  release(): Promise<void> {
    this.calls.push('release')
    return this.failing ? Promise.reject(new Error('away')) : Promise.resolve()
  }

  pause(): Promise<void> {
    this.calls.push('pause')
    return this.failing ? Promise.reject(new Error('away')) : Promise.resolve()
  }

  pausedUntil(): Promise<number> {
    this.calls.push('pausedUntil')
    return this.failing ? Promise.reject(new Error('away')) : Promise.resolve(this.pausedAt)
  }

  pausedAt = 0

  leave(): Promise<void> {
    this.calls.push('leave')
    return this.failing ? Promise.reject(new Error('away')) : Promise.resolve()
  }
}

describe('the turns that every process shares, with those of this process behind them', () => {
  const log = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  let shared: Counted
  let own: Counted
  let now: number
  let turns: FailSafeTurns

  beforeEach(() => {
    shared = new Counted()
    own = new Counted()
    now = 1000
    turns = new FailSafeTurns(shared, own, log, () => now)
  })

  it('use the shared turns alone while they answer', async () => {
    await turns.take(ASK)

    expect(shared.calls).toEqual(['take'])
    expect(own.calls).toEqual([])
  })

  it('go on with the turns of this process while the shared ones are away, and say so once', async () => {
    shared.failing = true

    expect(await turns.take(ASK)).toEqual({ granted: true, address: 'main' })
    await turns.take(ASK)
    now += SHARED_TURNS_RETRY_MS - 1
    await turns.take(ASK)

    expect(shared.calls).toEqual(['take'])
    expect(own.calls).toEqual(['take', 'take', 'take'])
    expect(log.warn).toHaveBeenCalledTimes(1)
  })

  it('grant the turn of this process at the time it is, when the shared ask took its time before it failed', async () => {
    shared.failing = true
    shared.onTake = () => {
      now += 2000
    }

    await turns.take({ ...ASK, now: 1000 })

    expect(own.asked[0]?.now).toBe(3000)
  })

  it('ask the shared turns again after a while, and say once that they are back', async () => {
    shared.failing = true
    await turns.take(ASK)
    shared.failing = false
    now += SHARED_TURNS_RETRY_MS
    await turns.take(ASK)
    await turns.take(ASK)

    expect(shared.calls).toEqual(['take', 'take', 'take'])
    expect(log.info).toHaveBeenCalledTimes(1)
  })

  it('ask them again after a while that fails too, and say it once more only after they were back', async () => {
    shared.failing = true
    await turns.take(ASK)
    now += SHARED_TURNS_RETRY_MS
    await turns.take(ASK)

    expect(shared.calls).toEqual(['take', 'take'])
    expect(log.warn).toHaveBeenCalledTimes(1)
  })

  it('give back and leave in both, and never fail for the shared ones', async () => {
    await turns.release(TICKET, 'main')
    await turns.leave(TICKET)
    expect(shared.calls).toEqual(['release', 'leave'])
    expect(own.calls).toEqual(['release', 'leave'])

    shared.failing = true
    await expect(turns.release(TICKET, 'main')).resolves.toBeUndefined()
    // After that failure the shared turns are not asked until their time
    await turns.leave(TICKET)
    expect(shared.calls).toEqual(['release', 'leave', 'release'])
  })
})
