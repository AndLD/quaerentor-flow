import { PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SupportReportPanel } from '@/components/admin/support/support-report-panel'
import { Link } from '@/i18n/navigation'
import { adminPageAt } from '@/lib/admin/pages'
import { readSupportReport } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The way back to the board: an async page cannot use `useTranslations`. */
function BackToBoard(): JSX.Element {
  const t = useTranslations('AdminSupport')
  return (
    <Link href="/admin/support" className="tap-line text-sm underline-offset-4 hover:underline">
      {t('back')}
    </Link>
  )
}

/** One report of a user for the admins (task 18.4): read with `support.view`, answered and moved with `support.manage`. */
export default async function SupportReportPage({
  params
}: {
  params: Promise<{ locale: string; reportId: string }>
}): Promise<JSX.Element> {
  const { locale, reportId } = await params
  const access = await requireAdminPage(locale, adminPageAt('/support'))
  const report = await readSupportReport(reportId)
  if (report === null) notFound()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <BackToBoard />
      <SupportReportPanel
        report={report}
        canManage={access.permissions.includes(PERMISSION.SupportManage)}
        timeZone={await adminTimeZone(locale)}
      />
    </div>
  )
}
