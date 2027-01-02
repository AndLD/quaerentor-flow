import { PERMISSION } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SupportIncidentPanel } from '@/components/admin/support/support-incident-panel'
import { Link } from '@/i18n/navigation'
import { adminPageAt } from '@/lib/admin/pages'
import { readSupportIncident } from '@/lib/admin/read-admin'
import { sentryEventUrl } from '@/lib/admin/sentry-link'
import { readReporting } from '@/lib/errors/read-reporting'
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

/** One incident for the admins (task 18.4): read with `support.view`, its severity set with `support.manage`. */
export default async function SupportIncidentPage({
  params
}: {
  params: Promise<{ locale: string; incidentId: string }>
}): Promise<JSX.Element> {
  const { locale, incidentId } = await params
  const access = await requireAdminPage(locale, adminPageAt('/support'))
  const incident = await readSupportIncident(incidentId)
  if (incident === null) notFound()
  const reporting = await readReporting()
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <BackToBoard />
      <SupportIncidentPanel
        incident={incident}
        sentryUrl={sentryEventUrl(reporting?.dsn, incident.sentryIssue)}
        canManage={access.permissions.includes(PERMISSION.SupportManage)}
        timeZone={await adminTimeZone(locale)}
      />
    </div>
  )
}
