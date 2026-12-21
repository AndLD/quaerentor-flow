'use client'

import { type Bot, type Destination, destinationTokenSchema, updateBotSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'
import { ChannelMode } from '@/components/bots/channels/channel-mode'

interface ChannelItemProps {
  readonly bot: Bot
  readonly destination: Destination
  readonly onChanged: (bot: Bot) => void
}

/** One channel of a bot: its mode, the hint of its token, a new token for it, and its removal. */
export function ChannelItem({ bot, destination, onChanged }: ChannelItemProps): JSX.Element {
  const t = useTranslations('Bots.channels')
  const { channel } = destination
  const hint = bot.tokens.find((token) => token.destinationId === destination.id)?.hint
  return (
    <li className="grid min-w-0 gap-3 wrap-anywhere">
      <h3 data-selectable className="font-medium">
        {channel}
      </h3>
      <ChannelMode bot={bot} destination={destination} name={channel} onChanged={onChanged} />
      <p className="text-sm text-muted-foreground">{hint === undefined ? t('noToken') : t('hasToken', { hint })}</p>
      <TokenForm bot={bot} destination={destination} onChanged={onChanged} />
      <RemoveChannel bot={bot} destination={destination} onChanged={onChanged} />
    </li>
  )
}

function TokenForm({ bot, destination, onChanged }: ChannelItemProps): JSX.Element {
  const t = useTranslations('Bots.channels.token')
  const [api] = useState(() => createApiClient())
  const [token, setToken] = useState('')
  const [saved, setSaved] = useState(false)
  const { id: destinationId, channel } = destination

  const form = useApiForm({
    schema: destinationTokenSchema,
    send: (body) =>
      api.PUT('/bots/{botId}/destinations/{destinationId}/token', {
        params: { path: { botId: bot.id, destinationId } },
        body
      }),
    onSuccess: (_body, status) => {
      setToken('')
      setSaved(true)
      onChanged({ ...bot, tokens: [...bot.tokens.filter((other) => other.destinationId !== destinationId), status] })
    }
  })

  return (
    <form
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run({ token })
      }}
    >
      <TextField
        name="token"
        type="password"
        label={t('label', { channel })}
        autoComplete="off"
        value={token}
        error={form.invalid.includes('token') ? t('error') : undefined}
        onChange={(event) => {
          setToken(event.target.value)
        }}
      />
      <SubmitButton pending={form.pending} label={t('submit', { channel })} pendingLabel={t('checking')} />
      <FormStatus text={saved ? t('saved') : null} />
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** The removal of a channel, which asks to be confirmed before it sends anything. */
function RemoveChannel({ bot, destination, onChanged }: ChannelItemProps): JSX.Element {
  const t = useTranslations('Bots.channels.remove')
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)
  const { channel } = destination

  const form = useApiForm({
    schema: updateBotSchema,
    send: (body) => api.PUT('/bots/{botId}', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (_body, answer) => {
      onChanged(answer)
    }
  })

  if (!confirming) {
    return (
      <Button
        variant="outline"
        className="h-auto min-h-9 w-fit max-w-full whitespace-normal border-destructive text-destructive"
        onClick={() => {
          setConfirming(true)
        }}
      >
        {t('button', { channel })}
      </Button>
    )
  }
  const { configuration, version } = bot
  const remaining = configuration.destinations.filter((other) => other.id !== destination.id)
  return (
    <div role="group" aria-label={t('confirm', { channel })} className="grid gap-3">
      <p className="text-sm">{t('confirm', { channel })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="border-destructive text-destructive"
          disabled={form.pending}
          onClick={() => void form.run({ version, configuration: { ...configuration, destinations: remaining } })}
        >
          <PendingLabel pending={form.pending} label={t('yes')} pendingLabel={t('working')} />
        </Button>
        <Button
          variant="ghost"
          disabled={form.pending}
          onClick={() => {
            setConfirming(false)
          }}
        >
          {t('no')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </div>
  )
}
