import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PlansPanel } from '@/components/admin/plans-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readAdminPlans, readSalesRequests } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function PlansTitle(): JSX.Element {
  const t = useTranslations('Admin.plansPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The plans (task 17.2): each plan's name, place, visibility, prices and limits, for an admin with `plans.manage`. */
export default async function PlansPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/plans'))
  const timeZone = await adminTimeZone(locale)
  const [{ plans }, { requests }] = await Promise.all([readAdminPlans(), readSalesRequests()])
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PlansTitle />
      <PlansPanel initial={plans} requests={requests} timeZone={timeZone} />
    </div>
  )
}
