/** The days of the week, as a bot's fixed items name them (task 8.9 of 0.1.0). */
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/** The day of the week of a moment in a time zone. */
export function weekdayOf(at: Date, timeZone: string): Weekday {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(at).toLowerCase() as Weekday
}
