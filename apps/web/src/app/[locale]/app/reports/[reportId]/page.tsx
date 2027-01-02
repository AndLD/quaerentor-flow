import { REPORT_RULES, REPORT_STATUS } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { ReportConversation } from '@/components/reports/report-conversation'
import { ReplyForm } from '@/components/reports/reply-form'
import { ReportStatus } from '@/components/reports/report-status'
import { Link } from '@/i18n/navigation'
import { readReport, readReportAllowance } from '@/lib/reports/read-reports'
import { AREA_PATH, REPORTS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** One of the user's reports: its status, its conversation, and the form to write on (task 18.2). */
export default async function ReportPage({
  params
}: {
  params: Promise<{ locale: string; reportId: string }>
}): Promise<JSX.Element> {
  const { locale, reportId } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  const [report, allowance, t] = await Promise.all([
    readReport(reportId),
    readReportAllowance(),
    getTranslations('Reports')
  ])
  if (report === null) notFound()
  const timeZone = timeZoneName(account.timeZone)
  const closed = report.status === REPORT_STATUS.Resolved || report.status === REPORT_STATUS.WontFix
  const reopenable = report.reopenableUntil !== null
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <header className="grid gap-2">
        <Link href={REPORTS_PATH} className="tap-line text-sm underline-offset-4 hover:underline">
          {t('backToList')}
        </Link>
        <h1 data-selectable className="text-2xl font-semibold wrap-anywhere">
          {report.title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>{t(`kind.${report.kind}`)}</span>
          <ReportStatus status={report.status} />
        </p>
      </header>
      <ReportConversation messages={report.messages} timeZone={timeZone} />
      {closed && !reopenable ? (
        <div className="grid gap-2">
          <p role="status">{t('reply.tooLate', { days: REPORT_RULES.reopenDays })}</p>
          <Link href={`${REPORTS_PATH}/new`} className="tap-line w-fit underline underline-offset-4">
            {t('reply.newReport')}
          </Link>
        </div>
      ) : (
        <ReplyForm reportId={report.id} reopens={closed} pictures={allowance.pictures} />
      )}
    </div>
  )
}
