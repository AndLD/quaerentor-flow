import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { DeletionCard } from '@/components/account/deletion-card'
import { AREA_PATH, DELETION_PATH } from '@/lib/session/areas'
import { readSession } from '@/lib/session/read-session'

/** The page of a person whose account is being deleted (task 12.18): the only page they have until the data is erased or they keep the account. */
export default async function DeletionPage({ params }: { params: Promise<{ locale: string }> }): Promise<JSX.Element> {
  const { locale } = await params
  const account = await readSession()
  if (account === null) redirect(`/${locale}/sign-in?next=${encodeURIComponent(DELETION_PATH)}`)
  if (account.eraseAt === null) redirect(`/${locale}${AREA_PATH.Cabinet}`)
  return <DeletionCard email={account.email} eraseAt={account.eraseAt} timeZone={account.timeZone} />
}
