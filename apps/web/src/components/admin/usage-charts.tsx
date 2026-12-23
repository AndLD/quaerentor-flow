'use client'

import {
  USAGE_SAMPLE_SECONDS,
  USAGE_SPAN,
  USAGE_SPAN_SECONDS,
  type UsageSeries,
  type UsageSpan
} from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { axisTop, coordinates, latestOf, runsOf } from '@/lib/admin/usage-chart'

const MEGABYTE = 1024 * 1024
const SIZE = { width: 300, height: 80 } as const
const SPANS = Object.values(USAGE_SPAN)

type Figure = UsageSeries['figures'][number]

/** One figure against its limit: a line for each stretch with samples, and the limit as a dashed line where it is in the axis. */
function Chart({ figure, series, label }: { figure: Figure; series: UsageSeries; label: string }): JSX.Element {
  const top = axisTop(figure.values, figure.limit)
  const spanSeconds = USAGE_SPAN_SECONDS[series.span]
  const runs = runsOf(series.times, figure.values, series.pointSeconds)
  const limitAt = figure.limit === null ? null : SIZE.height - (Math.min(figure.limit, top) / top) * SIZE.height
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(SIZE.width)} ${String(SIZE.height)}`}
      preserveAspectRatio="none"
      className="h-24 w-full rounded border border-border bg-background"
    >
      {limitAt !== null && (
        <line
          x1={0}
          x2={SIZE.width}
          y1={limitAt}
          y2={limitAt}
          className="stroke-destructive"
          strokeDasharray="4 3"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {runs.map((run) => {
        const points = coordinates(run, series, spanSeconds, top, SIZE)
        const key = String(run[0]?.at)
        // A lone sample has no line to draw: a short stroke shows it
        const [only] = points
        return points.length === 1 && only !== undefined ? (
          <line
            key={key}
            x1={only.x}
            x2={only.x + 0.01}
            y1={only.y}
            y2={only.y}
            className="stroke-primary-accent"
            strokeWidth={4}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <polyline
            key={key}
            points={points.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ')}
            fill="none"
            className="stroke-primary-accent"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
}

/** The use of resources over time (task 13.17): a chart for each figure against its limit, which takes the new samples while the page is seen. */
export function UsageCharts({ initial, timeZone }: { initial: UsageSeries; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminDashboard.usage')
  const format = useFormatter()
  const [span, setSpan] = useState<UsageSpan>(initial.span)
  const [series, setSeries] = useState(initial)
  const [api] = useState(() => createApiClient())

  useEffect(() => {
    let current = true
    const load = async (): Promise<void> => {
      try {
        const { data } = await api.GET('/admin/dashboard/usage/{span}', { params: { path: { span } } })
        if (current && data !== undefined) setSeries(data)
      } catch {
        // The next look tries again; the charts keep what they show
      }
    }
    const look = (): void => {
      if (document.visibilityState === 'visible') void load()
    }
    if (span !== initial.span) void load()
    // Not while the page is hidden; at once when it is seen again
    const timer = setInterval(look, USAGE_SAMPLE_SECONDS * 1000)
    document.addEventListener('visibilitychange', look)
    return () => {
      current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [api, span, initial.span])

  const megabytes = (bytes: number): string =>
    t('megabytes', { value: format.number(bytes / MEGABYTE, { maximumFractionDigits: bytes < 10 * MEGABYTE ? 1 : 0 }) })
  const shown = (at: number): string =>
    format.dateTime(new Date(at * 1000), {
      timeZone,
      ...(series.span === USAGE_SPAN.Week || series.span === USAGE_SPAN.Month
        ? { dateStyle: 'medium' as const }
        : { timeStyle: 'short' as const })
    })
  const nowOf = ({ values, limit }: Figure): string => {
    const used = latestOf(values)
    if (used === null) return t('none')
    return limit === null || limit === 0
      ? t('nowNoLimit', { used: megabytes(used) })
      : t('now', {
          used: megabytes(used),
          limit: megabytes(limit),
          share: format.number(used / limit, { style: 'percent' })
        })
  }

  return (
    <div className="grid gap-4" data-points={series.times.length} data-span={series.span}>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <div role="group" aria-label={t('spans')} className="flex flex-wrap gap-2">
        {SPANS.map((each) => (
          <Button
            key={each}
            variant={each === span ? 'default' : 'outline'}
            size="sm"
            aria-pressed={each === span}
            onClick={() => {
              setSpan(each)
            }}
          >
            {t(`span.${each}`)}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {series.figures.map((figure) => {
          const name = t(`names.${figure.resource}`)
          const now = nowOf(figure)
          return (
            <section key={figure.resource} className="grid gap-1" aria-label={name}>
              <h3 className="font-medium">{name}</h3>
              <p className="text-sm">{now}</p>
              <Chart
                figure={figure}
                series={series}
                label={t('chart', { name, span: t(`span.${series.span}`), now })}
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{shown(series.until - USAGE_SPAN_SECONDS[series.span])}</span>
                <span>{shown(series.until)}</span>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
