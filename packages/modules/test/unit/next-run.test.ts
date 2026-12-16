import { nextRunOf } from '../../src/bots/domain/next-run.js'

const iso = (date: Date | null): string | null => date && date.toISOString()

describe("the next run of a bot's schedule", () => {
  it("is the first of the day's times after now, read in the bot's time zone", () => {
    const times = ['07:00', '16:00']

    // 08:00 in Kyiv (UTC+2 in winter): the next time is 16:00 the same day
    expect(iso(nextRunOf(times, 'Europe/Kyiv', new Date('2026-12-12T06:00:00Z')))).toBe('2026-12-12T14:00:00.000Z')
    // Before the first time
    expect(iso(nextRunOf(times, 'Europe/Kyiv', new Date('2026-12-12T01:00:00Z')))).toBe('2026-12-12T05:00:00.000Z')
    // After the last time, the first one of the next day
    expect(iso(nextRunOf(times, 'Europe/Kyiv', new Date('2026-12-12T20:00:00Z')))).toBe('2026-12-13T05:00:00.000Z')
  })

  it('does not take the time that is now, and follows a zone that is another day than UTC', () => {
    expect(iso(nextRunOf(['10:00'], 'UTC', new Date('2026-12-12T10:00:00Z')))).toBe('2026-12-13T10:00:00.000Z')
    // 23:30 on the 12th in New York is 04:30 on the 13th in UTC; its 09:00 is 14:00 UTC the same local day
    expect(iso(nextRunOf(['09:00'], 'America/New_York', new Date('2026-12-13T04:30:00Z')))).toBe(
      '2026-12-13T14:00:00.000Z'
    )
    // 01:00 on the 13th in Auckland (UTC+13) is the 12th in UTC
    expect(iso(nextRunOf(['09:00'], 'Pacific/Auckland', new Date('2026-12-12T12:00:00Z')))).toBe(
      '2026-12-12T20:00:00.000Z'
    )
  })

  it('keeps the wall clock across a change of the clock, and has none for a schedule with no time', () => {
    // Kyiv moves to summer time on 29 March 2026 at 03:00: 07:00 is UTC+3 after it, UTC+2 before it
    expect(iso(nextRunOf(['07:00'], 'Europe/Kyiv', new Date('2026-03-28T12:00:00Z')))).toBe('2026-03-29T04:00:00.000Z')
    expect(iso(nextRunOf(['07:00'], 'Europe/Kyiv', new Date('2026-03-27T12:00:00Z')))).toBe('2026-03-28T05:00:00.000Z')
    expect(nextRunOf([], 'UTC', new Date('2026-12-12T10:00:00Z'))).toBeNull()
  })
})
