/** The time zone the service's days begin in, for what the admins count by day. */
export const SERVICE_TIME_ZONE = 'Europe/Kyiv'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** The wall clock of an instant in a time zone, as the milliseconds since the epoch that the same wall clock has in UTC. */
function wallClockMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric'
  }).formatToParts(new Date(instant))
  const value = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((part) => part.type === type)?.value)
  return Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'))
}

/** The instant at which a time zone's wall clock reads `wallMs` (a wall clock that does not exist or exists twice gets one of its instants). */
function instantOf(wallMs: number, timeZone: string): number {
  let instant = wallMs
  // The offset at the guess may differ from the offset at the answer across a change of the clock: two rounds settle it
  for (let round = 0; round < 2; round += 1) instant = wallMs - (wallClockMs(instant, timeZone) - instant)
  return instant
}

/**
 * The first time after `now` at which a schedule's daily times (`HH:MM`, read in `timeZone`) fire; null when it has none. The schedule
 * runs in the queue (record 0004); this is the same times read for the cabinet to show.
 */
export function nextRunOf(times: readonly string[], timeZone: string, now: Date): Date | null {
  const today = Math.floor(wallClockMs(now.getTime(), timeZone) / DAY) * DAY
  const instants = [0, 1, 2].flatMap((day) =>
    times.map((time) => {
      const [hours, minutes] = time.split(':').map(Number)
      return instantOf(today + day * DAY + Number(hours) * 60 * MINUTE + Number(minutes) * MINUTE, timeZone)
    })
  )
  const next = instants.filter((instant) => instant > now.getTime()).sort((a, b) => a - b)[0]
  return next === undefined ? null : new Date(next)
}

/** The instant at which the day `daysAgo` days before the day of `now` began in a time zone. */
export function dayStartOf(now: Date, timeZone: string, daysAgo: number): Date {
  const today = Math.floor(wallClockMs(now.getTime(), timeZone) / DAY) * DAY
  return new Date(instantOf(today - daysAgo * DAY, timeZone))
}
