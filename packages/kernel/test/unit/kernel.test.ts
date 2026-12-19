import { failed, succeeded, systemClock } from '../../src/index.js'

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
