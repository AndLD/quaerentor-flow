'use client'

import type { FetchingRule, OutsideFetcher } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { useSourceName } from './source-name'

/** The fetching servers: the main server and the others of the list, with whether they answer, what they read and what they did in 24 hours. An admin with `fetchers.manage` changes them in the form below (28.10). */
export function OutsideFetchersCard({
  fetchers,
  timeZone
}: {
  fetchers: readonly OutsideFetcher[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminOutsideSources.fetchers')
  const columns: [Column<OutsideFetcher>, ...Column<OutsideFetcher>[]] = [
    {
      key: 'name',
      heading: t('columns.name'),
      address: true,
      cell: (fetcher) => (fetcher.main ? t('main') : fetcher.name)
    },
    { key: 'address', heading: t('columns.address'), address: true, cell: (fetcher) => fetcher.publicAddress ?? '—' },
    {
      key: 'state',
      heading: t('columns.state'),
      cell: (fetcher) => <FetcherState fetcher={fetcher} timeZone={timeZone} />
    },
    { key: 'reads', heading: t('columns.reads'), cell: (fetcher) => <FetcherReads rule={fetcher.reads} /> },
    {
      key: 'day',
      heading: t('columns.day'),
      cell: (fetcher) =>
        t('counts', { requests: fetcher.day.requests, refused: fetcher.day.refused, failed: fetcher.day.failed })
    }
  ]
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <DataTable label={t('title')} columns={columns} rows={fetchers} rowKey={(fetcher) => fetcher.name} />
      {fetchers.length === 1 && <p className="text-sm text-muted-foreground">{t('onlyMain')}</p>}
    </SettingsCard>
  )
}

/** Whether a server is paused, answers or does not, and since when. */
export function FetcherState({ fetcher, timeZone }: { fetcher: OutsideFetcher; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminOutsideSources.fetchers')
  const zoned = useZonedTime(timeZone)
  return (
    <>
      {fetcher.paused && <span className="block font-medium">{t('paused')}</span>}
      {fetcher.main || fetcher.answers === true ? (
        <span className="block">
          {fetcher.since === null ? t('answers') : t('answersSince', { time: zoned.timeToSecond(fetcher.since) })}
        </span>
      ) : fetcher.answers === false ? (
        <span className="block font-medium text-destructive">
          {t('silentSince', { time: zoned.timeToSecond(fetcher.since ?? '') })}
        </span>
      ) : (
        <span className="block text-muted-foreground">{t('notAsked')}</span>
      )}
    </>
  )
}

/** What a server reads, in words, the sources named as the page names them. */
export function FetcherReads({ rule }: { rule: FetchingRule | null }): JSX.Element {
  const t = useTranslations('AdminOutsideSources.fetchers')
  const name = useSourceName()
  if (rule === null) return <>{t('readsNothing')}</>
  if (rule.kind === 'all') return <>{t('readsAll')}</>
  const names = rule.sources.map(name).join(', ')
  if (rule.sources.length === 0) return <>{rule.kind === 'only' ? t('readsNothing') : t('readsAll')}</>
  return <>{rule.kind === 'only' ? t('readsOnly', { sources: names }) : t('readsExcept', { sources: names })}</>
}
