import { failed, ongoingOfUser, succeeded, systemClock } from '../../src/index.js'

describe('the kernel', () => {
  it('tells the time of the system', () => {
    const before = Date.now()
    const now = systemClock.now().getTime()

    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(Date.now())
  })

  it('tells a success from a failure', () => {
    expect(succeeded(1)).toEqual({ ok: true, value: 1 })
    expect(failed('no')).toEqual({ ok: false, error: 'no' })
  })
})

describe('the names of what goes on for a user', () => {
  it('start with the user, so that the erasure of the account finds them all', () => {
    expect(ongoingOfUser('u1')).toBe('user:u1:')
  })
})
