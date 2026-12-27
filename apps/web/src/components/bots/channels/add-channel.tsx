'use client'

import { addDestinationSchema, type Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type RefObject, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { SecretField } from '@/components/account/secret-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { useLeaveTexts } from '@/components/ui/use-leave-texts'
import { createApiClient } from '@/lib/api/client'
import { newDestinationOf } from '@/lib/bots/new-destination'
import { useApiForm } from '@/lib/forms/use-api-form'
import { ChannelStepsList } from './channel-steps'

/** Two addresses of one channel: Telegram does not tell a @username's letters apart by their case. */
const sameChannel = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase()

/** The button that opens the form of a new channel in a window, and the word that the channel was added once the window is closed. */
export function AddChannel({ bot, onAdded }: { bot: Bot; onAdded: (bot: Bot) => void }): JSX.Element {
  const t = useTranslations('Bots.channels.add')
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [added, setAdded] = useState<string | null>(null)

  return (
    <div className="grid gap-3">
      <Button
        ref={opener}
        type="button"
        variant="outline"
        onClick={() => {
          setAdded(null)
          setOpen(true)
        }}
      >
        {t('title')}
      </Button>
      <FormStatus text={added === null ? null : t('added', { channel: added })} />
      {open && (
        <AddChannelForm
          bot={bot}
          returnTo={opener}
          onClose={() => {
            setOpen(false)
          }}
          onAdded={(channel, answer) => {
            setOpen(false)
            setAdded(channel)
            onAdded(answer)
          }}
        />
      )}
    </div>
  )
}

/** A channel added with the token of its Telegram bot, which Telegram checks before anything is kept. */
function AddChannelForm({
  bot,
  returnTo,
  onClose,
  onAdded
}: {
  bot: Bot
  returnTo: RefObject<HTMLElement | null>
  onClose: () => void
  onAdded: (channel: string, bot: Bot) => void
}): JSX.Element {
  const t = useTranslations('Bots.channels.add')
  const leave = useLeaveTexts()
  const [api] = useState(() => createApiClient())
  const [channel, setChannel] = useState('')
  const [token, setToken] = useState('')
  const [taken, setTaken] = useState(false)

  const form = useApiForm({
    schema: addDestinationSchema,
    send: (body) => api.POST('/bots/{botId}/destinations', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (body, answer) => {
      onAdded(body.destination.channel, answer)
    }
  })
  const errorOfChannel = (): string | undefined => {
    if (taken) return t('taken')
    return form.invalid.includes('destination') ? t('channelError') : undefined
  }

  return (
    <Modal
      title={t('title')}
      closeLabel={t('close')}
      dirty={channel !== '' || token !== ''}
      leave={leave}
      returnTo={returnTo}
      onClose={onClose}
    >
      <ChannelStepsList />
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          const address = channel.trim()
          const has = bot.configuration.destinations.some((other) => sameChannel(other.channel, address))
          setTaken(has)
          if (has) return
          const destination = newDestinationOf(address, bot.configuration.language)
          void form.run({ version: bot.version, token, destination })
        }}
      >
        <TextField
          name="channel"
          label={t('channel')}
          hint={t('channelHint')}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={channel}
          error={errorOfChannel()}
          onChange={(event) => {
            setChannel(event.target.value)
            setTaken(false)
          }}
        />
        <SecretField
          name="token"
          label={t('token')}
          hint={t('tokenHint')}
          value={token}
          error={form.invalid.includes('token') ? t('tokenError') : undefined}
          onChange={(event) => {
            setToken(event.target.value)
          }}
        />
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={form.pending} label={t('submit')} pendingLabel={t('checking')} />
          <ModalCancel>{t('cancel')}</ModalCancel>
        </div>
        <FormFailure failure={form.failure} />
      </form>
    </Modal>
  )
}
