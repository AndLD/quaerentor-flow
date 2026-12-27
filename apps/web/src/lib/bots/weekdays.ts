import { WEEKDAY, type Weekday } from '@quaerentor/contracts'

/** The days in the order of the week, Monday first. */
const WEEK: readonly Weekday[] = Object.values(WEEKDAY)

/** The first Monday of 2024, from which the weekdays' names are read. */
const MONDAY = Date.UTC(2024, 0, 1)
const DAY_MS = 24 * 60 * 60 * 1000

/** The name of one day of the week in a language, as the language writes it on its own ("Monday", "понеділок"). */
export function weekdayName(locale: string, day: Weekday): string {
  const at = MONDAY + WEEK.indexOf(day) * DAY_MS
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(at)
}

/** The days in the order of the week, whatever the order they were stored in. */
export function inWeekOrder(days: readonly Weekday[]): Weekday[] {
  return WEEK.filter((day) => days.includes(day))
}

/** The days named in a language, in the order of the week, as a list that reads in it ("Monday, Tuesday and Friday"). */
export function weekdayList(locale: string, days: readonly Weekday[]): string {
  const names = inWeekOrder(days).map((day) => weekdayName(locale, day))
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names)
}
