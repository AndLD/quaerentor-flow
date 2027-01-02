import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { PlansPage } from '@/components/plans/plans-page'
import { readMyTrial } from '@/lib/billing/read-trial'
import { readPlans } from '@/lib/plans/read-plans'
import { readSession } from '@/lib/session/read-session'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Plans')
  return { title: t('title'), description: t('lead') }
}

/**
 * The plans with their limits (task 14.7), read from the API at every request; the gateway sends a buyer back here after the payment
 * (`?checkout=done`, task 17.3), and the page says that the plan follows once the gateway confirms it. A signed-in person also sees their trial (task 17.4).
 */
export default async function PlansRoute({
  searchParams
}: {
  searchParams: Promise<{ checkout?: string | string[] }>
}): Promise<JSX.Element> {
  const paid = (await searchParams).checkout === 'done'
  const account = await readSession()
  const [plans, trial] = await Promise.all([readPlans(), account === null ? null : readMyTrial()])
  return <PlansPage plans={plans} paid={paid} trial={trial} timeZone={account?.timeZone ?? 'UTC'} />
}
