import type { JSX } from 'react'
import { UnsubscribeCard } from '@/components/account/unsubscribe-card'

/** The link of an email that stops a group of emails: the token is in the address, and the card asks before it uses it. */
export default async function UnsubscribePage({
  searchParams
}: {
  searchParams: Promise<{ token?: string }>
}): Promise<JSX.Element> {
  const { token } = await searchParams
  return <UnsubscribeCard token={token ?? null} />
}
