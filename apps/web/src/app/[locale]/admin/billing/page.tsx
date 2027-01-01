import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BillingPanel } from '@/components/admin/billing-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readBilling } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function BillingTitle(): JSX.Element {
  const t = useTranslations('AdminBilling')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/** The subscriptions and the payments, for the admins who help users (task 17.8): read only, and no card. */
export default async function BillingPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/billing'))
  const timeZone = await adminTimeZone(locale)
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <BillingTitle />
      <BillingPanel first={await readBilling()} timeZone={timeZone} />
    </div>
  )
}
