'use client'

import type { BotInvitation } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { CopyLink } from './copy-link'

/** The key of the words for what the owner stays as after the handover that an invitation offers (task 22.6). */
const keepsKey = (keeps: BotInvitation['keeps']): 'keepsNone' | 'keepsViewer' | 'keepsEditor' | 'keepsManager' =>
  keeps === 'manager'
    ? 'keepsManager'
    : keeps === 'editor'
      ? 'keepsEditor'
      : keeps === 'viewer'
        ? 'keepsViewer'
        : 'keepsNone'

/** The invitations of the bot that wait, each with the link to copy and the way to take it back; while no email goes out the owner sends the link (task 22.4). */
export function InvitationRows({
  botId,
  invitations,
  emailGoesOut,
  onChanged
}: {
  botId: string
  invitations: readonly BotInvitation[]
  emailGoesOut: boolean
  onChanged: () => Promise<void>
}): JSX.Element {
  const t = useTranslations('Sharing.window.waiting')
  const [api] = useState(() => createApiClient())
  const [failure, setFailure] = useState<Failure | null>(null)
  const [links, setLinks] = useState<Readonly<Record<string, string>>>({})

  async function showLink(invitationId: string): Promise<void> {
    setFailure(null)
    try {
      const { data, error } = await api.GET('/bots/{botId}/invitations/{invitationId}/link', {
        params: { path: { botId, invitationId } }
      })
      if (data === undefined) setFailure(failureOf(error))
      else setLinks((known) => ({ ...known, [invitationId]: data.link }))
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }

  async function takeBack(invitationId: string): Promise<void> {
    setFailure(null)
    try {
      const { data, error } = await api.DELETE('/bots/{botId}/invitations/{invitationId}', {
        params: { path: { botId, invitationId } }
      })
      if (data === undefined) setFailure(failureOf(error))
      else await onChanged()
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }

  return (
    <section aria-labelledby="share-waiting" className="grid gap-2">
      <h3 id="share-waiting" className="text-sm font-medium">
        {t('title')}
      </h3>
      {invitations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <>
          {!emailGoesOut && <p className="text-sm">{t('sendYourself')}</p>}
          <ul className="grid gap-2" data-testid="invitations">
            {invitations.map((invitation) => {
              const link = links[invitation.id]
              return (
                <li key={invitation.id} className="grid min-w-0 gap-2 rounded-md border p-3">
                  <p className="text-sm break-all" data-selectable>
                    {invitation.access === 'owner'
                      ? t('lineOwner', { email: invitation.email, keeps: t(keepsKey(invitation.keeps)) })
                      : t('line', { email: invitation.email, access: t(invitation.access) })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {link === undefined ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="show-link"
                        onClick={() => {
                          void showLink(invitation.id)
                        }}
                      >
                        {t('copyLink')}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void takeBack(invitation.id)
                      }}
                    >
                      {t('takeBack', { email: invitation.email })}
                    </Button>
                  </div>
                  {link !== undefined && <CopyLink link={link} />}
                </li>
              )
            })}
          </ul>
        </>
      )}
      <FormFailure failure={failure} />
    </section>
  )
}
