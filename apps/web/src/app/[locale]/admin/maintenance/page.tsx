import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { MaintenancePanel } from '@/components/admin/maintenance-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'
import { readEmailSending } from '@/lib/admin/read-admin'
import { readMaintenance } from '@/lib/site/maintenance'

/** The title of the page: an async page cannot use `useTranslations`. */
function MaintenanceTitle(): JSX.Element {
  const t = useTranslations('Admin.maintenancePage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The maintenance mode (task 14.6): start it at once or announce it for a time, and end it or cancel the announcement. */
export default async function MaintenancePage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/maintenance'))
  const timeZone = await adminTimeZone(locale)
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <MaintenanceTitle />
      <MaintenancePanel initial={await readMaintenance()} timeZone={timeZone} sending={await readEmailSending()} />
    </div>
  )
}
