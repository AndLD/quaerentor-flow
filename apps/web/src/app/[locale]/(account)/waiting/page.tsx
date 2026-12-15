import { ACCOUNT_ACCESS } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { WaitingCard } from '@/components/account/waiting-card'
import { AREA_PATH, WAITING_PATH } from '@/lib/session/areas'
import { readSession } from '@/lib/session/read-session'

/** The page of a person on the waiting list (task 12.16): the only page they have until an admin lets them in. */
export default async function WaitingPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await readSession()
  if (account === null) redirect(`/${locale}/sign-in?next=${encodeURIComponent(WAITING_PATH)}`)
  if (account.access === ACCOUNT_ACCESS.Active) redirect(`/${locale}${AREA_PATH.Cabinet}`)
  return <WaitingCard email={account.email} />
}
