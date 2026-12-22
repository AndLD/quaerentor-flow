import { MINUTE_MS, minuteOf, RAW_SAMPLES_KEPT_MS, MINUTE_SAMPLES_KEPT_MS } from '../../src/resource-samples.js'

describe('the minute of a sample', () => {
  it('starts at the minute that the time falls in', () => {
    expect(minuteOf(new Date('2026-12-21T12:00:59.999Z'))).toEqual(new Date('2026-12-21T12:00:00Z'))
    expect(minuteOf(new Date('2026-12-21T12:01:00Z'))).toEqual(new Date('2026-12-21T12:01:00Z'))
    expect(MINUTE_MS).toBe(60_000)
  })

  it('keeps the samples as taken for an hour, and the minutes for 30 days', () => {
    expect(RAW_SAMPLES_KEPT_MS).toBe(3_600_000)
    expect(MINUTE_SAMPLES_KEPT_MS).toBe(30 * 24 * 3_600_000)
  })
})
