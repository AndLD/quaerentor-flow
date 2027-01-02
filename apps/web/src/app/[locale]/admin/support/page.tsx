import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SupportBoardPanel } from '@/components/admin/support/support-board-panel'
import { SupportCleanupCard } from '@/components/admin/support/support-cleanup-card'
import { adminPageAt } from '@/lib/admin/pages'
import { readIncidentCleanup, readSupportIncidents, readSupportReports } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function SupportTitle(): JSX.Element {
  const t = useTranslations('Admin.supportPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The board of support (task 18.4): the users' reports and the incidents the service found, and the clean-up of the closed incidents. */
export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/support'))
  const timeZone = await adminTimeZone(locale)
  const [reports, incidents, cleanup] = await Promise.all([
    readSupportReports(),
    readSupportIncidents(),
    readIncidentCleanup()
  ])
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <SupportTitle />
      <SupportBoardPanel reports={reports} incidents={incidents} timeZone={timeZone} />
      <SupportCleanupCard initial={cleanup} canManage={access.permissions.includes(PERMISSION.SupportManage)} />
    </div>
  )
}
