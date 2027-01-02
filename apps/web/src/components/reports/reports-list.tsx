import type { ReportSummary } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { REPORTS_PATH } from '@/lib/session/areas'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { ReportStatus } from './report-status'

/** The user's reports, the last changed first, each a link to its conversation; an answer that waits is marked. */
export function ReportsList({
  reports,
  timeZone
}: {
  reports: readonly ReportSummary[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Reports')
  const { time } = useZonedTime(timeZone)
  if (reports.length === 0) return <p className="text-muted-foreground">{t('none')}</p>
  return (
    <ul className="grid gap-3">
      {reports.map((report) => (
        <li key={report.id} className="grid min-w-0 gap-1 rounded-md border p-3">
          <Link
            href={`${REPORTS_PATH}/${report.id}`}
            data-selectable
            className="tap-line font-medium wrap-anywhere underline-offset-4 hover:underline"
          >
            {report.title}
          </Link>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>{t(`kind.${report.kind}`)}</span>
            <ReportStatus status={report.status} />
            <time dateTime={report.updatedAt}>{time(report.updatedAt)}</time>
          </p>
          {report.answered && <p className="text-sm font-medium">{t('answered')}</p>}
        </li>
      ))}
    </ul>
  )
}
