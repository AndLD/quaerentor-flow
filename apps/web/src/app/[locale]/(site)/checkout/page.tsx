import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { CheckoutPage, checkoutPlanOf } from '@/components/plans/checkout-page'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Checkout')
  return { title: t('title') }
}

/** The checkout (task 14.7): it says that payments come later; the plan chosen on the plans page is named in the query. */
export default async function CheckoutRoute({
  searchParams
}: {
  searchParams: Promise<{ plan?: string | string[] }>
}): Promise<JSX.Element> {
  return <CheckoutPage plan={checkoutPlanOf((await searchParams).plan)} />
}
