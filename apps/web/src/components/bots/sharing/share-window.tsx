'use client'

import type { BotGuest, BotInvitation, RequestSecretStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type RefObject, useCallback, useEffect, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { createApiClient } from '@/lib/api/client'
import { type Failure, NETWORK_FAILURE } from '@/lib/forms/failure'
import { AccessExplained } from './access-explained'
import { GuestRows } from './guest-rows'
import { HandoverForm } from './handover-form'
import { InvitationRows } from './invitation-rows'
import { InviteForm } from './invite-form'
import { KeyOrigins } from './key-origins'

/** What the window has read of the bot's sharing. */
interface Read {
  readonly guests: readonly BotGuest[]
  readonly invitations: readonly BotInvitation[]
  readonly secrets: readonly RequestSecretStatus[]
  /** Whether the service sends emails at all (it sends none until the emails of 16.7). */
  readonly emailGoesOut: boolean
}

/**
 * The window where the owner shares a bot (task 22.4): what each access allows, said before anything is sent; whether an email goes out; the form; the
 * people with their access; the invitations that wait; and the places each key of a data request is given for. It reads them when it opens.
 */
export function ShareWindow({
  botId,
  name,
  returnTo,
  onClose
}: {
  botId: string
  name: string
  returnTo: RefObject<HTMLElement | null>
  onClose: () => void
}): JSX.Element {
  const t = useTranslations('Sharing.window')
  const [api] = useState(() => createApiClient())
  const [read, setRead] = useState<Read | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)

  const load = useCallback(async (): Promise<void> => {
    const path = { params: { path: { botId } } }
    try {
      const [guests, invitations, secrets] = await Promise.all([
        api.GET('/bots/{botId}/guests', path),
        api.GET('/bots/{botId}/invitations', path),
        api.GET('/bots/{botId}/request-secrets', path)
      ])
      if (guests.data === undefined || invitations.data === undefined || secrets.data === undefined) {
        setFailure(NETWORK_FAILURE)
        return
      }
      setFailure(null)
      setRead({
        guests: guests.data.guests,
        invitations: invitations.data.invitations,
        secrets: secrets.data.secrets,
        emailGoesOut: invitations.data.emailGoesOut
      })
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }, [api, botId])

  useEffect(() => {
    // Reads on opening: the lists are the store's, so a state set after the answer is the way to show them
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  return (
    <Modal
      title={t('title', { name })}
      closeLabel={t('close')}
      returnTo={returnTo}
      onClose={onClose}
      className="max-w-2xl"
    >
      <AccessExplained />
      <FormFailure failure={failure} />
      {read === null ? (
        failure === null && (
          <p role="status" className="text-sm">
            {t('loading')}
          </p>
        )
      ) : (
        <>
          <InviteForm botId={botId} emailGoesOut={read.emailGoesOut} onInvited={load} />
          <GuestRows botId={botId} guests={read.guests} onChanged={load} />
          <InvitationRows
            botId={botId}
            invitations={read.invitations}
            emailGoesOut={read.emailGoesOut}
            onChanged={load}
          />
          <KeyOrigins secrets={read.secrets} />
          <HandoverForm botId={botId} emailGoesOut={read.emailGoesOut} onOffered={load} />
        </>
      )}
      <div className="flex justify-end">
        <ModalCancel>{t('close')}</ModalCancel>
      </div>
    </Modal>
  )
}
