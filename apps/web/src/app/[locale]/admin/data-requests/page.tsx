import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { DataRequestsPanel } from '@/components/admin/data-requests-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readBlockedDomains, readDataRequestHosts } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function DataRequestsTitle(): JSX.Element {
  const t = useTranslations('Admin.dataRequestsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The users' data requests (task 13.10): the outside domains they called with their failures, and the global block list of domains. */
export default async function DataRequestsPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/data-requests'))
  const timeZone = await adminTimeZone(locale)
  const canView = access.permissions.includes(PERMISSION.RequestsView)
  const [hosts, blocked] = await Promise.all([canView ? readDataRequestHosts() : null, readBlockedDomains()])
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <DataRequestsTitle />
      <DataRequestsPanel
        hosts={hosts}
        blocked={blocked}
        timeZone={timeZone}
        canBlock={access.permissions.includes(PERMISSION.RequestsBlock)}
      />
    </div>
  )
}
