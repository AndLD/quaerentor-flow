'use client'

import { API_ERROR_CODE, type OutsideLimit, type OutsideSource, type ShownOutsideCounts } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { OutsideLimitForm } from './outside-limit-form'
import { useSourceName } from './source-name'

/** The counts that the table lists, in its order. */
const COUNTS = [
  'requests',
  'refused',
  'triedAgain',
  'failed',
  'empty',
  'leftOut',
  'noTurn'
] as const satisfies readonly (keyof ShownOutsideCounts)[]

/** One outside source: whether anything holds its requests back and how, its queue, its pause, what its requests came to, who fetches it, and the form of its limit. */
export function OutsideSourceCard({
  source,
  timeZone,
  onChanged,
  onStale
}: {
  source: OutsideSource
  timeZone: string
  onChanged: (source: OutsideSource) => void
  /** What the page shows of the source is out of date: it is read again. */
  onStale: () => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources')
  const name = useSourceName()
  const shown = name(source.id)
  return (
    <section aria-label={shown} className="grid gap-4 rounded-xl border bg-card p-4">
      <header className="grid gap-1">
        <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{shown}</h3>
        <p className="text-sm text-muted-foreground">{source.changed ? t('setByAdmin') : t('isDefault')}</p>
      </header>
      <dl className="grid gap-3 text-sm @sm:grid-cols-2">
        <div className="grid gap-1 @sm:col-span-2">
          <dt className="font-medium">{t('limitTitle')}</dt>
          <dd data-testid={`limit-${source.id}`}>
            {source.unlimited ? <strong>{t('nothingHoldsBack')}</strong> : <LimitSummary limit={source.limit} />}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="font-medium">{t('queueTitle')}</dt>
          <dd>
            {source.waiting === 0
              ? t('nothingWaits')
              : t('waiting', { count: source.waiting, seconds: Math.round(source.longestWaitMs / 1000) })}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="font-medium">{t('fetchedTitle')}</dt>
          <dd>
            {source.fetchedBy.length === 0
              ? t('fetchedByNone')
              : t('fetchedBy', {
                  servers: source.fetchedBy.map((server) => (server === 'main' ? t('mainServer') : server)).join(', ')
                })}
          </dd>
        </div>
        <div className="grid gap-1 @sm:col-span-2">
          <dt className="font-medium">{t('pauseTitle')}</dt>
          <dd>
            {source.pausedUntil === null ? (
              t('notPaused')
            ) : (
              <PausedUntil
                id={source.id}
                until={source.pausedUntil}
                timeZone={timeZone}
                onChanged={onChanged}
                onStale={onStale}
              />
            )}
          </dd>
        </div>
      </dl>
      <CountsTable source={source} />
      <details className="group" open={source.named || undefined}>
        <summary className="cursor-pointer text-sm font-medium">{t('changeLimit')}</summary>
        <div className="mt-3 @container">
          {/* The form begins again when the limit changes under it: its fields are the limit's */}
          <OutsideLimitForm key={JSON.stringify(source.limit)} source={source} onChanged={onChanged} />
        </div>
      </details>
    </section>
  )
}

/** The parts of a limit that hold requests back, in words. */
function LimitSummary({ limit }: { limit: OutsideLimit }): JSX.Element {
  const t = useTranslations('AdminOutsideSources.summary')
  const seconds = (ms: number): number => ms / 1000
  return (
    <ul className="grid gap-1">
      {limit.pause !== null &&
        (limit.pause.fromMs === limit.pause.toMs ? (
          <li>{t('pauseFixed', { seconds: seconds(limit.pause.fromMs) })}</li>
        ) : (
          <li>{t('pause', { from: seconds(limit.pause.fromMs), to: seconds(limit.pause.toMs) })}</li>
        ))}
      {limit.perMinute !== null && <li>{t('perMinute', { count: limit.perMinute })}</li>}
      {limit.perHour !== null && <li>{t('perHour', { count: limit.perHour })}</li>}
      {limit.atOnce !== null && <li>{t('atOnce', { count: limit.atOnce })}</li>}
      <li>{t('tries', { count: limit.tries })}</li>
    </ul>
  )
}

/** The pause a refusal set, with the button that ends it. */
function PausedUntil({
  id,
  until,
  timeZone,
  onChanged,
  onStale
}: {
  id: string
  until: string
  timeZone: string
  onChanged: (source: OutsideSource) => void
  onStale: () => void
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/outside-sources/{source}/pause', { params: { path: { source: id } } }),
    onSuccess: (_body, next) => {
      onChanged(next)
    },
    // The pause had ended by itself, or another admin ended it: the page reads the source again
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.NotFound) return false
      onStale()
      return true
    }
  })
  return (
    <div className="grid gap-2">
      <p>{t('pausedUntil', { time: zoned.timeToSecond(until) })}</p>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={form.pending}
          onClick={() => {
            void form.run({})
          }}
        >
          <PendingLabel pending={form.pending} label={t('endPause')} pendingLabel={t('working')} />
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </div>
  )
}

/** What the source's requests came to in the last 24 hours and 7 days. */
function CountsTable({ source }: { source: OutsideSource }): JSX.Element {
  const t = useTranslations('AdminOutsideSources')
  return (
    <table className="w-full text-sm" aria-label={t('countsLabel', { source: source.id })}>
      <thead>
        <tr className="text-left text-muted-foreground">
          <th scope="col" className="py-1 pr-2 font-medium">
            {t('countsTitle')}
          </th>
          <th scope="col" className="px-2 py-1 text-right font-medium">
            {t('last24h')}
          </th>
          <th scope="col" className="py-1 pl-2 text-right font-medium">
            {t('last7d')}
          </th>
        </tr>
      </thead>
      <tbody>
        {COUNTS.map((count) => (
          <tr key={count} className="border-t">
            <th scope="row" className="py-1 pr-2 text-left font-normal">
              {t(`counts.${count}`)}
            </th>
            <td className="px-2 py-1 text-right tabular-nums">{source.day[count]}</td>
            <td className="py-1 pl-2 text-right tabular-nums">{source.week[count]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
