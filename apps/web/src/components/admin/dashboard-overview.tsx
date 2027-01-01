'use client'

import type { AdminDashboard, FailedRun, QueueHealth, ServiceHealth, UsageSeries } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Column, DataTable } from '@/components/data/data-table'
import { FoldedAtFirst } from '@/components/ui/fold'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { Link } from '@/i18n/navigation'
import { UsageCharts } from './usage-charts'

type Columns<Row> = [Column<Row>, ...Column<Row>[]]

function Services({ services }: { services: ServiceHealth[] }): JSX.Element {
  const t = useTranslations('AdminDashboard.services')
  const columns: Columns<ServiceHealth> = [
    {
      key: 'service',
      heading: t('service'),
      cell: ({ service, group }) => (group === null ? t(`names.${service}`) : t('runnerOf', { group }))
    },
    {
      key: 'state',
      heading: t('state'),
      // A circle, which the eye catches in a list; its word is its name and its hint, for a screen reader and for who tells no colours apart (I-134)
      cell: ({ up }) => (
        <span role="img" aria-label={t(up ? 'up' : 'down')} title={t(up ? 'up' : 'down')}>
          {up ? '🟢' : '🔴'}
        </span>
      )
    }
  ]
  return (
    <DataTable
      label={t('table')}
      columns={columns}
      rows={services}
      rowKey={({ service, group }) => `${service}:${group ?? ''}`}
    />
  )
}

function Failures({
  runs,
  opensRuns,
  timeZone
}: {
  runs: AdminDashboard['runs']
  opensRuns: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard.runs')
  const { time: when } = useZonedTime(timeZone)
  const columns: Columns<FailedRun> = [
    {
      key: 'at',
      heading: t('at'),
      cell: (run) =>
        opensRuns ? <Link href={`/admin/bots/${run.botId}/runs/${run.runId}`}>{when(run.at)}</Link> : when(run.at)
    },
    { key: 'bot', heading: t('bot'), cell: (run) => run.botName },
    { key: 'owner', heading: t('owner'), cell: (run) => run.ownerEmail ?? '—' },
    {
      key: 'state',
      heading: t('state'),
      cell: (run) => t(`states.${run.state === 'failed' ? 'failed' : 'not_delivered'}`)
    },
    { key: 'error', heading: t('error'), cell: (run) => <span className="break-words">{run.error ?? '—'}</span> }
  ]
  return (
    <>
      <p>{t('summary', { total: runs.total, failed: runs.failed })}</p>
      {runs.failures.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable label={t('table')} columns={columns} rows={runs.failures} rowKey={(run) => run.runId} />
      )}
    </>
  )
}

/** The line that a folded table of the queues keeps: the failed jobs, the queues that nothing takes, or that all is well, so that folding hides no alarm. */
function useQueuesSummary({ queues }: { queues: QueueHealth[] }): { text: string; alert: boolean } {
  const t = useTranslations('AdminDashboard.queues')
  if (queues.length === 0) return { text: t('unreachable'), alert: true }
  const failed = queues.reduce((sum, queue) => sum + queue.failed, 0)
  const untaken = queues.filter(({ runners }) => runners === 0).map(({ name }) => name)
  const alarms = [
    ...(failed > 0 ? [t('summaryFailed', { count: failed })] : []),
    ...(untaken.length > 0 ? [t('summaryUntaken', { names: untaken.join(', ') })] : [])
  ]
  return alarms.length === 0
    ? { text: t('summaryWell', { count: queues.length }), alert: false }
    : { text: alarms.join('; '), alert: true }
}

function QueuesFold({ queues }: { queues: QueueHealth[] }): JSX.Element {
  const t = useTranslations('AdminDashboard.queues')
  const { text, alert } = useQueuesSummary({ queues })
  return (
    <Section id="queues" title={t('title')}>
      <FoldedAtFirst
        clamped={false}
        title={
          <span className={alert ? 'font-medium text-destructive' : 'font-normal text-muted-foreground'}>{text}</span>
        }
      >
        <Queues queues={queues} />
      </FoldedAtFirst>
    </Section>
  )
}

function Queues({ queues }: { queues: QueueHealth[] }): JSX.Element {
  const t = useTranslations('AdminDashboard.queues')
  if (queues.length === 0) return <p className="text-muted-foreground">{t('unreachable')}</p>
  const columns: Columns<QueueHealth> = [
    { key: 'name', heading: t('name'), cell: (queue) => queue.name },
    ...(['waiting', 'active', 'delayed', 'failed'] as const).map((count) => ({
      key: count,
      heading: t(count),
      cell: (queue: QueueHealth) => queue[count]
    }))
  ]
  return <DataTable label={t('table')} columns={columns} rows={queues} rowKey={(queue) => queue.name} />
}

type RefusalCount = AdminDashboard['topicRefusals']['counts'][number]
type RefusalReport = AdminDashboard['topicRefusals']['reports'][number]

/** The topics the test mode refused, counted by kind, and the refusals their users reported as wrong. */
function Refusals({
  refusals,
  opensUsers,
  timeZone
}: {
  refusals: AdminDashboard['topicRefusals']
  opensUsers: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard.topics')
  const { time: when } = useZonedTime(timeZone)
  const counts: Columns<RefusalCount> = [
    { key: 'kind', heading: t('kind'), cell: ({ kind }) => t(`kinds.${kind}`) },
    { key: 'refused', heading: t('refused'), cell: ({ refused }) => refused },
    { key: 'reported', heading: t('reported'), cell: ({ reported }) => reported }
  ]
  const reports: Columns<RefusalReport> = [
    {
      key: 'at',
      heading: t('at'),
      cell: ({ userId, reportedAt }) =>
        opensUsers && userId !== null ? (
          <Link href={`/admin/users/${userId}`}>{when(reportedAt)}</Link>
        ) : (
          when(reportedAt)
        )
    },
    { key: 'kind', heading: t('kind'), cell: ({ kind }) => t(`kinds.${kind}`) }
  ]
  if (refusals.counts.length === 0) return <p className="text-sm text-muted-foreground">{t('none')}</p>
  return (
    <div className="grid gap-3">
      <DataTable label={t('table')} columns={counts} rows={refusals.counts} rowKey={({ kind }) => kind} />
      {refusals.reports.length > 0 && (
        <DataTable
          label={t('reports')}
          columns={reports}
          rows={refusals.reports}
          rowKey={({ userId, kind, reportedAt }) => `${userId ?? ''}:${kind}:${reportedAt}`}
        />
      )}
    </div>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: JSX.Element }): JSX.Element {
  return (
    <section id={id} className="grid scroll-mt-4 gap-4" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** The health of the services, today's runs and their failures, the queues, and the use of what the service has. */
export function DashboardOverview({
  dashboard,
  usage,
  opensRuns,
  opensUsers,
  timeZone
}: {
  dashboard: AdminDashboard
  usage: UsageSeries
  opensRuns: boolean
  opensUsers: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard')
  return (
    <>
      <Section id="services" title={t('services.title')}>
        <Services services={dashboard.services} />
      </Section>
      <Section id="runs" title={t('runs.title')}>
        <div className="grid gap-3">
          <Failures runs={dashboard.runs} opensRuns={opensRuns} timeZone={timeZone} />
        </div>
      </Section>
      <QueuesFold queues={dashboard.queues} />
      <Section id="usage" title={t('usage.title')}>
        <UsageCharts initial={usage} timeZone={timeZone} />
      </Section>
      <Section id="topics" title={t('topics.title')}>
        <Refusals refusals={dashboard.topicRefusals} opensUsers={opensUsers} timeZone={timeZone} />
      </Section>
    </>
  )
}
