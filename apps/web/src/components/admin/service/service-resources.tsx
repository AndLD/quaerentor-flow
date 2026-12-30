import type { FunnelWeek, ServiceCheck, ServiceKeyResource, ServiceResources, TestDay } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { type Column, DataTable } from '@/components/data/data-table'
import { FoldedAtFirst } from '@/components/ui/fold'
import { DayChart } from './day-chart'
import { KeyActions } from './key-actions'

const MICROS = 1_000_000

type Columns<Row> = [Column<Row>, ...Column<Row>[]]

/** Whether a key or the bot passed its last check, with its last good answer and the reason of its last bad one. */
function Check({ check, timeZone }: { check: ServiceCheck; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminDashboard.service.check')
  const { time: when } = useZonedTime(timeZone)
  const { okAt, badAt, reason } = check
  if (okAt === null && badAt === null) return <p className="text-muted-foreground">{t('never')}</p>
  // The later of the two says how it is now
  const failing = badAt !== null && (okAt === null || badAt > okAt)
  return (
    <div className="grid gap-1 text-sm">
      <p className={failing ? 'font-medium text-destructive' : 'font-medium'}>{t(failing ? 'failing' : 'well')}</p>
      {okAt !== null && <p>{t('okAt', { when: when(okAt) })}</p>}
      {badAt !== null && reason !== null && <p>{t('badAt', { when: when(badAt), reason: t(`reasons.${reason}`) })}</p>}
    </div>
  )
}

function Key({
  resource,
  manages,
  timeZone
}: {
  resource: ServiceKeyResource
  manages: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard.service.key')
  const format = useFormatter()
  const {
    id,
    provider,
    label,
    cap,
    requests,
    botRequests,
    left,
    inputTokens,
    outputTokens,
    costMicros,
    outFor,
    endsOn
  } = resource
  const name = t('name', { provider, label })
  const used = t('used', { requests, cap, left })
  return (
    <section aria-label={name} className="grid gap-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold break-words">{name}</h3>
      {outFor !== null && <p className="font-medium text-destructive">{t(`out.${outFor}`)}</p>}
      <Check check={resource.check} timeZone={timeZone} />
      <progress className="h-2 w-full" max={Math.max(cap, 1)} value={Math.min(requests, cap)} aria-label={used} />
      <p className="text-sm">{used}</p>
      <p className="text-sm">{t('uses', { tests: requests - botRequests, bots: botRequests })}</p>
      {inputTokens + outputTokens > 0 && (
        <p className="text-sm">{t('tokens', { input: inputTokens, output: outputTokens })}</p>
      )}
      {costMicros > 0 && (
        <p className="text-sm">
          {t('cost', { cost: format.number(costMicros / MICROS, { style: 'currency', currency: 'USD' }) })}
        </p>
      )}
      {endsOn !== null && <p className="text-sm font-medium">{t('endsOn', { day: endsOn })}</p>}
      <DayChart
        label={t('chart', { name, total: resource.days.reduce((sum, day) => sum + day.requests, 0) })}
        days={resource.days.map(({ day, requests: value }) => ({ day, value }))}
      />
      {manages && <KeyActions id={id} name={name} out={outFor !== null} />}
    </section>
  )
}

function TestDays({ days }: { days: TestDay[] }): JSX.Element {
  const t = useTranslations('AdminDashboard.service.tests')
  const made = days.filter(({ runs }) => runs > 0).reverse()
  const columns: Columns<TestDay> = [
    { key: 'day', heading: t('day'), cell: ({ day }) => day },
    ...(['runs', 'empty', 'refused', 'failed'] as const).map((count) => ({
      key: count,
      heading: t(count),
      cell: (row: TestDay) => row[count]
    }))
  ]
  if (made.length === 0) return <p className="text-muted-foreground">{t('none')}</p>
  return (
    <>
      <DayChart
        label={t('chart', { total: days.reduce((sum, { runs }) => sum + runs, 0) })}
        days={days.map(({ day, runs }) => ({ day, value: runs }))}
      />
      <DataTable label={t('table')} columns={columns} rows={made} rowKey={({ day }) => day} />
    </>
  )
}

type Step = FunnelWeek['steps'][number]

function Funnel({ weeks }: { weeks: FunnelWeek[] }): JSX.Element {
  const t = useTranslations('AdminDashboard.service.funnel')
  const format = useFormatter()
  const took = (minutes: number | null): string => {
    if (minutes === null) return '—'
    if (minutes < 60) return t('minutes', { minutes })
    const hours = Math.round(minutes / 60)
    return hours < 48 ? t('hours', { hours }) : t('days', { days: format.number(Math.round(hours / 24)) })
  }
  const columns: Columns<Step> = [
    { key: 'step', heading: t('step'), cell: ({ step }) => t(`steps.${step}`) },
    { key: 'reached', heading: t('reached'), cell: ({ reached }) => reached },
    { key: 'stopped', heading: t('stopped'), cell: ({ stopped }) => stopped },
    { key: 'took', heading: t('took'), cell: ({ medianMinutes }) => took(medianMinutes) }
  ]
  if (weeks.length === 0) return <p className="text-muted-foreground">{t('none')}</p>
  return (
    <>
      {weeks.map(({ week, signedUp, steps }) => {
        const title = t('week', { week, signedUp })
        return (
          <FoldedAtFirst
            key={week}
            title={
              <>
                {t('weekOf', { week })}{' '}
                <span className="font-normal text-muted-foreground">· {t('signedUp', { signedUp })}</span>
              </>
            }
          >
            <DataTable label={title} columns={columns} rows={steps} rowKey={({ step }) => step} />
          </FoldedAtFirst>
        )
      })}
    </>
  )
}

/**
 * The service's own resources on the dashboard (task 21.7): each key and the Telegram bot, what the test mode brings and the way of the users,
 * and, with `defaults.manage`, the actions and a link to the limits of the test mode, which are set on the page Defaults (I-241). No key is ever shown.
 */
export function ServiceResourcesSection({
  resources,
  manages,
  timeZone
}: {
  resources: ServiceResources
  manages: boolean
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDashboard.service')
  const { keys, bot, testDays, funnel } = resources
  return (
    <>
      <section aria-labelledby="service-keys" className="grid gap-3">
        <h2 id="service-keys" className="text-lg font-semibold">
          {t('keys')}
        </h2>
        {keys.length === 0 && <p className="text-muted-foreground">{t('noKeys')}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {keys.map((resource) => (
            <Key key={resource.id} resource={resource} manages={manages} timeZone={timeZone} />
          ))}
        </div>
        <section aria-label={t('bot')} className="grid gap-2 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">{t('bot')}</h3>
          <Check check={bot} timeZone={timeZone} />
        </section>
      </section>
      <section aria-labelledby="service-tests" className="grid gap-3">
        <h2 id="service-tests" className="text-lg font-semibold">
          {t('tests.title')}
        </h2>
        <TestDays days={testDays} />
      </section>
      <section aria-labelledby="service-funnel" className="grid gap-3">
        <h2 id="service-funnel" className="text-lg font-semibold">
          {t('funnel.title')}
        </h2>
        <Funnel weeks={funnel} />
      </section>
      {manages && (
        <section aria-labelledby="service-limits" className="grid gap-2">
          <h2 id="service-limits" className="text-lg font-semibold">
            {t('limits.title')}
          </h2>
          <p className="text-sm">
            {t('limits.movedBefore')}{' '}
            <Link href="/admin/defaults#free-tests" className="font-medium underline underline-offset-4">
              {t('limits.movedLink')}
            </Link>
          </p>
        </section>
      )}
    </>
  )
}
