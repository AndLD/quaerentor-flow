'use client'

import { addDestinationSchema, type Bot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { newDestinationOf } from '@/lib/bots/new-destination'
import { useApiForm } from '@/lib/forms/use-api-form'

/** Two addresses of one channel: Telegram does not tell a @username's letters apart by their case. */
const sameChannel = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase()

/** A channel added with the token of its Telegram bot, which Telegram checks before anything is kept. */
export function AddChannelCard({ bot, onAdded }: { bot: Bot; onAdded: (bot: Bot) => void }): JSX.Element {
  const t = useTranslations('Bots.channels.add')
  const [api] = useState(() => createApiClient())
  const [channel, setChannel] = useState('')
  const [token, setToken] = useState('')
  const [taken, setTaken] = useState(false)
  const [added, setAdded] = useState<string | null>(null)

  const form = useApiForm({
    schema: addDestinationSchema,
    send: (body) => api.POST('/bots/{botId}/destinations', { params: { path: { botId: bot.id } }, body }),
    onSuccess: (body, answer) => {
      setChannel('')
      setToken('')
      setAdded(body.destination.channel)
      onAdded(answer)
    }
  })
  const errorOfChannel = (): string | undefined => {
    if (taken) return t('taken')
    return form.invalid.includes('destination') ? t('channelError') : undefined
  }

  return (
    <SettingsCard title={t('title')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setAdded(null)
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
        <TextField
          name="token"
          type="password"
          label={t('token')}
          hint={t('tokenHint')}
          autoComplete="off"
          value={token}
          error={form.invalid.includes('token') ? t('tokenError') : undefined}
          onChange={(event) => {
            setToken(event.target.value)
          }}
        />
        <SubmitButton pending={form.pending} label={t('submit')} pendingLabel={t('checking')} />
        <FormStatus text={added === null ? null : t('added', { channel: added })} />
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
