import type { JSX } from 'react'
import { BillingPage } from '@/components/billing/billing-page'
import { readBilling } from '@/lib/billing/read-billing'
import { AREA_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/** Billing in the cabinet (task 17.7): the plan, the next payment, the change and the cancellation, and the way to the gateway's page for the card and the invoices. */
export default async function BillingSettingsPage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const account = await requireAccount(locale, AREA_PATH.Cabinet)
  return <BillingPage view={await readBilling()} timeZone={account.timeZone} />
}
