'use client'

import { type Review, REVIEW_AT_END, REVIEW_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useSyncExternalStore } from 'react'
import { useZonedTime } from '@/lib/time/use-zoned-time'

const HOUR_MS = 3_600_000
const DAY_HOURS = 24
/** From this many hours on, an age is told in days. */
const DAYS_FROM_HOURS = 2 * DAY_HOURS

const noSubscription = (): (() => void) => () => undefined
/** The hour the browser is in: stable for an hour, so that the page reads the clock without a render for each tick, and the server reads none. */
const hourNow = (): number => Math.floor(Date.now() / HOUR_MS)
const noHour = (): null => null

/** How long a post has waited, as the page tells it: whole hours, or days from two days on; none before the browser's clock is read. */
export function useWaitedFor(since: string): string | null {
  const t = useTranslations('Runs.rules')
  // The clock is read in the browser only, so that the server and the browser never disagree on a text that depends on it
  const nowHour = useSyncExternalStore(noSubscription, hourNow, noHour)
  if (nowHour === null) return null
  const hours = Math.max(0, nowHour - Math.floor(Date.parse(since) / HOUR_MS))
  return hours >= DAYS_FROM_HOURS
    ? t('ageDays', { count: Math.floor(hours / DAY_HOURS) })
    : t('ageHours', { count: hours })
}

/**
 * The rules a post waits (or waited) under: how long, what happens at the end of the wait, and what happens to its items. A post keeps the
 * rules it was written under, so this is the post's, not the bot's settings of now (task 24.4).
 */
export function ReviewRules({ review, timeZone }: { review: Review; timeZone: string }): JSX.Element {
  const t = useTranslations('Runs.rules')
  const { time: when } = useZonedTime(timeZone)
  const noExpiry = review.expiresAt === undefined
  const published = review.state === REVIEW_STATE.Published
  return (
    <ul data-selectable className="grid gap-1 text-sm text-muted-foreground">
      <li>{noExpiry ? t('waitNoExpiry', { hours: review.waitHours }) : t('wait', { hours: review.waitHours })}</li>
      {!noExpiry && <li>{t(review.atEnd === REVIEW_AT_END.Publish ? 'endPublish' : 'endDrop')}</li>}
      {!published && !noExpiry && review.atEnd === REVIEW_AT_END.Drop && (
        <li>{t(review.freeItems ? 'itemsFreed' : 'itemsKept')}</li>
      )}
      {review.itemsFreed && <li>{t('wereFreed')}</li>}
      {review.remindedAt !== undefined && <li>{t('reminded', { when: when(review.remindedAt) })}</li>}
    </ul>
  )
}
