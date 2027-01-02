import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { CheckoutPage, checkoutPlanOf } from '@/components/plans/checkout-page'
import { readBuyingStatus } from '@/lib/billing/read-buying'
import { readPlans } from '@/lib/plans/read-plans'
import { readSession } from '@/lib/session/read-session'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Checkout')
  return { title: t('title') }
}

/**
 * The checkout (tasks 14.7, 17.3): the plan chosen on the plans page is named in the query; its prices, whether the visitor may buy now and who is
 * signed in are asked of the API at every request.
 */
export default async function CheckoutRoute({
  searchParams
}: {
  searchParams: Promise<{ plan?: string | string[] }>
}): Promise<JSX.Element> {
  const plan = checkoutPlanOf((await searchParams).plan)
  const [plans, status, account] = await Promise.all([readPlans(), readBuyingStatus(), readSession()])
  const prices = plans.plans.find(({ id }) => id === plan)?.prices ?? null
  return <CheckoutPage plan={plan} prices={prices} status={status} signedIn={account !== null} />
}
