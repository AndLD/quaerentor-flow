import { COUNT_HOUR_MS, hourOf, NO_COUNTS, OUTSIDE_COUNTER } from '../../src/outside-counts.js'

describe('the counts of the outside sources', () => {
  it('count by the hour: a time is in the hour that began at the last whole hour', () => {
    const hour = Math.floor(1_800_000_000_000 / COUNT_HOUR_MS) * COUNT_HOUR_MS

    expect(hourOf(hour)).toBe(hour)
    expect(hourOf(hour + COUNT_HOUR_MS - 1)).toBe(hour)
    expect(hourOf(hour + COUNT_HOUR_MS)).toBe(hour + COUNT_HOUR_MS)
  })

  it('start every counter of a source at none', () => {
    expect(Object.keys(NO_COUNTS).sort()).toEqual(Object.values(OUTSIDE_COUNTER).sort())
    expect(Object.values(NO_COUNTS).every((count) => count === 0)).toBe(true)
  })
})
