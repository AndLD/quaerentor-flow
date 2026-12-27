'use client'

import { declineInvitationSchema, type MyInvitation } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { z } from 'zod'
import { AccountCard } from '@/components/account/account-card'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import type { Opened } from '@/lib/invitations/read-invitation'
import { BOTS_PATH } from '@/lib/session/areas'

/** The invitation to a bot, with the answer to it: the person accepts and finds the bot, or declines and may refuse the owner's invitations from then on. */
export function InvitationCard({ opened }: { opened: Opened }): JSX.Element {
  const t = useTranslations('Invitations')
  const back = (
    <Link href={BOTS_PATH} className="tap-line text-sm underline underline-offset-4">
      {t('toBots')}
    </Link>
  )
  if (opened.kind === 'other') {
    return (
      <AccountCard title={t('otherTitle')} lead={t('other', { address: opened.address })} footer={back}>
        <p className="text-sm text-muted-foreground">{opened.address}</p>
      </AccountCard>
    )
  }
  if (opened.kind === 'gone') {
    return (
      <AccountCard title={t('goneTitle')} footer={back}>
        <p role="status">{t('gone')}</p>
      </AccountCard>
    )
  }
  return <Answer invitation={opened.invitation} back={back} />
}

function Answer({ invitation, back }: { invitation: MyInvitation; back: JSX.Element }): JSX.Element {
  const t = useTranslations('Invitations')
  const router = useRouter()
  const refuseId = useId()
  const [api] = useState(() => createApiClient())
  const [declined, setDeclined] = useState(false)
  const [refuseOwner, setRefuseOwner] = useState(false)
  const path = { invitationId: invitation.id }
  const accept = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/invitations/{invitationId}/accept', { params: { path } }),
    onSuccess: (_body, answer) => {
      router.push(`${BOTS_PATH}/${answer.botId}`)
    }
  })
  const decline = useApiForm({
    schema: declineInvitationSchema,
    send: (body) => api.POST('/invitations/{invitationId}/decline', { params: { path }, body }),
    onSuccess: () => {
      setDeclined(true)
    }
  })
  if (declined) {
    return (
      <AccountCard title={t('declinedTitle')} footer={back}>
        <p role="status">{t('declined')}</p>
      </AccountCard>
    )
  }
  const pending = accept.pending || decline.pending
  return (
    <AccountCard
      title={t('title', { owner: invitation.ownerName, bot: invitation.botName })}
      lead={t(invitation.access === 'editor' ? 'editorLead' : 'viewerLead')}
      footer={back}
    >
      <div className="grid gap-4">
        <div className="flex items-center gap-2">
          <Checkbox
            id={refuseId}
            checked={refuseOwner}
            onCheckedChange={(checked) => {
              setRefuseOwner(checked === true)
            }}
          />
          <Label htmlFor={refuseId}>{t('refuseOwner', { owner: invitation.ownerName })}</Label>
        </div>
        <FormFailure failure={accept.failure ?? decline.failure} />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending}
            onClick={() => {
              void accept.run({})
            }}
          >
            <PendingLabel pending={accept.pending} label={t('accept')} pendingLabel={t('accepting')} />
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              void decline.run({ refuseOwner })
            }}
          >
            <PendingLabel pending={decline.pending} label={t('decline')} pendingLabel={t('declining')} />
          </Button>
        </div>
      </div>
    </AccountCard>
  )
}
