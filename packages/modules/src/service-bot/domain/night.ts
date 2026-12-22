/** The hour of day, 0 to 23, where the time zone is. */
export function localHour(at: Date, timeZone: string): number {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(at))
  } catch {
    // A zone that the runtime does not know is read as UTC
    return at.getUTCHours()
  }
}

/** The night of a person, when the service's bot does not write: from 22 to 8 where they are. */
export const NIGHT = { from: 22, to: 8 } as const

export const isNight = (at: Date, timeZone: string): boolean => {
  const hour = localHour(at, timeZone)
  return hour >= NIGHT.from || hour < NIGHT.to
}
