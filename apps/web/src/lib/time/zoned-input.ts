const SECOND_MS = 1000

/** How far the wall clock of a zone is ahead of UTC at an instant, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric'
    })
      .formatToParts(new Date(instant))
      .map(({ type, value }) => [type, Number(value)])
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return wall - Math.floor(instant / SECOND_MS) * SECOND_MS
}

const INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/**
 * The instant, as an ISO time, of what a `datetime-local` input holds (`2026-12-24T10:00`) read on the wall clock of a time zone: the admin's own
 * account's, never the browser's (task I-132). Nothing for an empty or an unreadable value.
 */
export function zonedInputToIso(value: string, timeZone: string): string | null {
  const match = INPUT.exec(value)
  if (match === null) return null
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number]
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  // A day or an hour that the calendar does not have (February 31st) is rolled over by the clock: it is not the time that was meant
  if (new Date(wall).toISOString().slice(0, 16) !== value) return null
  // The offset at the guess may differ from the offset at the answer across a change of the clock: ask again at the answer
  const first = wall - offsetAt(wall, timeZone)
  const instant = wall - offsetAt(first, timeZone)
  return new Date(instant).toISOString()
}
