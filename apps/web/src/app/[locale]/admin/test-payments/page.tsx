import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { TestPaymentsPanel } from '@/components/admin/test-payments-panel'
import { adminPageAt } from '@/lib/admin/pages'
import { readTestPayments } from '@/lib/admin/read-admin'
import { adminTimeZone, requireAdminPage } from '@/lib/session/guards'

/** The title of the page: an async page cannot use `useTranslations`. */
function TestPaymentsTitle(): JSX.Element {
  const t = useTranslations('Admin.testPaymentsPage')
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('lead')}</p>
    </header>
  )
}

/**
 * The page of test payments (task 17.15): plans bought, changed and ended in the gateway's test store with no real money, for the admin's own
 * account, whatever the switch of buying says. The test store sends the admin back here with `?checkout=done`.
 */
export default async function TestPaymentsPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<JSX.Element> {
  const { locale } = await params
  await requireAdminPage(locale, adminPageAt('/test-payments'))
  const timeZone = await adminTimeZone(locale)
  const { checkout } = await searchParams
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <TestPaymentsTitle />
      <TestPaymentsPanel initial={await readTestPayments()} timeZone={timeZone} returned={checkout === 'done'} />
    </div>
  )
}
