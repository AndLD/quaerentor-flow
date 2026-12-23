'use client'

import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useSyncExternalStore } from 'react'

const FORMAT: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

const subscribeToNothing = (): (() => void) => () => undefined

/** Whether this is the browser, after the page was hydrated: the server and the first render of the browser say no, so that they agree. */
const useInBrowser = (): boolean =>
  useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false
  )

/**
 * The expected end of a maintenance, for a visitor with no account and so no time zone of their own: written in UTC where the server renders it,
 * and in the visitor's own zone, with the zone's offset, as soon as their browser has it.
 */
export function MaintenanceEnd({ iso }: { iso: string }): JSX.Element {
  const t = useTranslations('Maintenance')
  const locale = useLocale()
  const inBrowser = useInBrowser()
  const when = new Date(iso)
  const offset = new Intl.DateTimeFormat(locale, { timeZoneName: 'shortOffset' })
    .formatToParts(when)
    .filter((part) => part.type === 'timeZoneName')
    .map((part) => part.value)
    .join('')
  const time = inBrowser
    ? `${new Intl.DateTimeFormat(locale, FORMAT).format(when)} ${offset}`
    : t('utc', { time: new Intl.DateTimeFormat(locale, { ...FORMAT, timeZone: 'UTC' }).format(when) })
  return (
    <p className="text-sm" data-testid="maintenance-end">
      {t('until', { time })}
    </p>
  )
}
