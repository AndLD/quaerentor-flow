import type { JSX } from 'react'
import { InvitationCard } from '@/components/invitations/invitation-card'
import { readInvitation } from '@/lib/invitations/read-invitation'
import { INVITATIONS_PATH } from '@/lib/session/areas'
import { requireAccount } from '@/lib/session/guards'

/**
 * The invitation to a bot that a link of an email, or one that the owner copied, leads to, or a notification names (task 22.3). A visitor who is not
 * signed in signs in first and comes back; only the account with the invited address finds it, and the others are told that it is for another.
 */
export default async function InvitationPage({
  params
}: {
  params: Promise<{ locale: string; token: string }>
}): Promise<JSX.Element> {
  const { locale, token } = await params
  await requireAccount(locale, `${INVITATIONS_PATH}/${token}`)
  return <InvitationCard opened={await readInvitation(decodeURIComponent(token).replaceAll('~', '.'))} />
}
