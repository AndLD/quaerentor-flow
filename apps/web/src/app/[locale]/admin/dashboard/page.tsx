import { PERMISSION } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { DashboardOverview } from '@/components/admin/dashboard-overview'
import { DeadLetters } from '@/components/admin/dead-letters'
import { ServiceResourcesSection } from '@/components/admin/service/service-resources'
import { adminPageAt } from '@/lib/admin/pages'
import { readDashboard, readServiceResources, readUsageSeries } from '@/lib/admin/read-admin'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount, requireAdminPage } from '@/lib/session/guards'
import { timeZoneName } from '@/lib/settings/time-zones'

/** The title of the page: an async page cannot use `useTranslations`. */
function DashboardTitle(): JSX.Element {
  const t = useTranslations('Admin.dashboardPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** Whether the service is well (task 13.7). */
export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const access = await requireAdminPage(locale, adminPageAt('/dashboard'))
  const account = await requireAccount(locale, AREA_PATH.Admin)
  const timeZone = timeZoneName(account.timeZone)
  const [dashboard, resources, usage] = await Promise.all([readDashboard(), readServiceResources(), readUsageSeries()])
  const holds = access.permissions
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <DashboardTitle />
      <DashboardOverview
        dashboard={dashboard}
        usage={usage}
        timeZone={timeZone}
        // A run's page is the bots' one: it needs both of their permissions
        opensRuns={holds.includes(PERMISSION.BotsView) && holds.includes(PERMISSION.RunsView)}
        opensUsers={holds.includes(PERMISSION.UsersView)}
      />
      <ServiceResourcesSection
        resources={resources}
        manages={holds.includes(PERMISSION.DefaultsManage)}
        timeZone={timeZone}
      />
      <DeadLetters
        letters={dashboard.deadLetters}
        manages={holds.includes(PERMISSION.QueuesManage)}
        timeZone={timeZone}
      />
    </div>
  )
}
