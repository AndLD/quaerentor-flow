import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { AnalyticsPanel } from '@/components/admin/analytics-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readUmami, umamiDashboardUrl } from '@/lib/analytics/umami'
import { requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function AnalyticsTitle(): JSX.Element {
  const t = useTranslations('Admin.analyticsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The way to the website's statistics in Umami, and what the website sends it (task 14.12, `analytics.view` of Q20). */
export default async function AnalyticsPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/analytics'))
  const umami = await readUmami()
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <AnalyticsTitle />
      <AnalyticsPanel dashboardUrl={umami === null ? null : umamiDashboardUrl(umami)} />
    </div>
  )
}
