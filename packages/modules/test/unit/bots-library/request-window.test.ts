import type { Clock } from '@quaerentor/kernel'
import { RequestWindow } from '../../../src/bots-library/application/request-window.js'

function clockAt(start: number): { clock: Clock; move: (ms: number) => void } {
  let now = start
  return {
    clock: { now: () => new Date(now) },
    move: (ms) => {
      now += ms
    }
  }
}

describe('the limit of requests for a user (task 25.5)', () => {
  it('lets a user ask the limit within the window and turns the next request away', () => {
    const { clock } = clockAt(1_000_000)
    const window = new RequestWindow(clock, 3, 60_000)

    expect([1, 2, 3, 4].map(() => window.allows('ann'))).toEqual([true, true, true, false])
  })

  it('counts each user alone', () => {
    const { clock } = clockAt(1_000_000)
    const window = new RequestWindow(clock, 1, 60_000)

    expect(window.allows('ann')).toBe(true)
    expect(window.allows('bob')).toBe(true)
    expect(window.allows('ann')).toBe(false)
  })

  it('lets a user ask again once their requests are older than the window, and does not count a refused one', () => {
    const { clock, move } = clockAt(1_000_000)
    const window = new RequestWindow(clock, 2, 60_000)
    window.allows('ann')
    move(30_000)
    window.allows('ann')
    move(10_000)
    expect(window.allows('ann')).toBe(false)

    move(25_000) // the first request is 65 s old, the second 35 s
    expect(window.allows('ann')).toBe(true)
    expect(window.allows('ann')).toBe(false)
  })

  it('forgets the users that went quiet when it grows large', () => {
    const { clock, move } = clockAt(1_000_000)
    const window = new RequestWindow(clock, 1, 60_000)
    for (let user = 0; user < 5001; user += 1) window.allows(`user-${String(user)}`)
    move(120_000)

    expect(window.allows('user-0')).toBe(true)
    expect(window.allows('another')).toBe(true)
  })
})
