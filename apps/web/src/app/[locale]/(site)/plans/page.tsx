import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { PlansPage } from '@/components/plans/plans-page'
import { readPlans } from '@/lib/plans/read-plans'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Plans')
  return { title: t('title'), description: t('lead') }
}

/** The plans with their limits (task 14.7), read from the API at every request. */
export default async function PlansRoute(): Promise<JSX.Element> {
  return <PlansPage plans={await readPlans()} />
}
