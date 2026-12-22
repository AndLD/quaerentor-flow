import { useLocale } from 'next-intl'

/** How the times of a person's account are written. */
export interface ZonedTime {
  /** A moment as a date and the time of day, with the zone's offset after it: `Dec 22, 2026, 2:05 PM GMT+2`. */
  readonly time: (iso: string) => string
  /** The same to the second, for the entries of a log. */
  readonly timeToSecond: (iso: string) => string
  /** A moment as the date it falls on, alone. */
  readonly day: (iso: string) => string
}

/**
 * The one way the website writes a time (task I-132): in the time zone of the person's account, never the browser's and never a fixed UTC,
 * and a time of day always followed by the zone's offset, so that the reader sees which zone it is in. The offset (`GMT+2`) is the same in
 * every language and for every zone, where a short name (`EET`, `EST`) is not; the runtime cannot put it in the styles of a date and a time,
 * so it is added after them.
 */
export function useZonedTime(timeZone: string): ZonedTime {
  const locale = useLocale()
  const format = (iso: string, options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(new Date(iso))
  const offsetAt = (iso: string): string =>
    new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(iso))
      .filter((part) => part.type === 'timeZoneName')
      .map((part) => part.value)
      .join('')
  return {
    time: (iso) => `${format(iso, { dateStyle: 'medium', timeStyle: 'short' })} ${offsetAt(iso)}`,
    timeToSecond: (iso) => `${format(iso, { dateStyle: 'medium', timeStyle: 'medium' })} ${offsetAt(iso)}`,
    day: (iso) => format(iso, { dateStyle: 'medium' })
  }
}
