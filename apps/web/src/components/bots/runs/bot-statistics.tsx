import { type BotStatistics, STATISTICS_PERIOD } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'

const PERIODS = Object.values(STATISTICS_PERIOD)
const COUNTS = ['found', 'taken', 'published', 'rejected', 'deleted'] as const
type Channel = BotStatistics['channels'][number]

/** What happened to a bot's posts: per period, the news found and taken and the posts published, rejected and deleted, and per channel. */
export function BotStatisticsCard({ statistics }: { statistics: BotStatistics }): JSX.Element {
  const t = useTranslations('Runs.statistics')
  const periods: [Column<(typeof COUNTS)[number]>, ...Column<(typeof COUNTS)[number]>[]] = [
    { key: 'count', heading: t('count'), cell: (count) => t(`counts.${count}`) },
    ...PERIODS.map((period) => ({
      key: period,
      heading: t(`periods.${period}`),
      cell: (count: (typeof COUNTS)[number]) => statistics.periods[period][count]
    }))
  ]
  const channels: [Column<Channel>, ...Column<Channel>[]] = [
    { key: 'chat', heading: t('channel'), cell: (channel) => channel.chat },
    ...PERIODS.map((period) => ({
      key: period,
      heading: t(`periods.${period}`),
      cell: (channel: Channel) => t('sent', channel[period])
    }))
  ]
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <DataTable label={t('table')} columns={periods} rows={[...COUNTS]} rowKey={(count) => count} />
      {statistics.channels.length > 0 && (
        <DataTable
          label={t('channels')}
          columns={channels}
          rows={statistics.channels}
          rowKey={(channel) => channel.chat}
        />
      )}
    </SettingsCard>
  )
}
