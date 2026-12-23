import { MAINTENANCE_STATUS } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import type { JSX } from 'react'
import { MaintenanceCard } from '@/components/site/maintenance-card'
import { readMaintenance } from '@/lib/site/maintenance'

/** The page is no page for a search engine: every address answers with it while the maintenance is on, and none after. */
export const metadata: Metadata = { robots: { index: false, follow: false } }

/**
 * The page that every address of the website shows while it is under maintenance (task 14.6), with the expected end when an admin named one.
 * Asked for with no maintenance on, it says there is none, with the way to the front page.
 */
export default async function MaintenancePage({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<JSX.Element> {
  await params
  const state = await readMaintenance()
  return <MaintenanceCard active={state.status === MAINTENANCE_STATUS.Active} expectedEnd={state.expectedEnd} />
}
