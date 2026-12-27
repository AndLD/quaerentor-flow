'use client'

import { addTelegramBotSchema, type UserTelegramBot } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { SecretField } from '@/components/account/secret-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import type { TelegramBotsOfPage } from '@/lib/telegram/use-user-telegram-bots'
import { newBotUrl, suggestedUsername } from '@/lib/telegram/links'

/** The user's Telegram bot that will post: one they have here, a new one made in Telegram, or the token of another. */
export function TelegramBotStep({
  telegram,
  manager,
  suggestedName,
  selected,
  onSelect,
  used = []
}: {
  telegram: TelegramBotsOfPage
  manager: string
  suggestedName: string
  selected: string | undefined
  onSelect: (id: string) => void
  /** The owner's Telegram bots that the bot uses, offered to a manager of the bot (task I-233). */
  used?: readonly UserTelegramBot[]
}): JSX.Element {
  const t = useTranslations('Bots.channels.connect.bot')
  const group = useId()
  const [username, setUsername] = useState(suggestedUsername)
  const [pasting, setPasting] = useState(false)
  const bots = telegram.state?.bots ?? []

  return (
    <div className="grid gap-3">
      <h3 className="font-medium">{t('title')}</h3>
      {bots.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t('title')}</legend>
          {bots.map((bot) => (
            <label key={bot.id} className="flex min-w-0 items-center gap-2 text-sm wrap-anywhere">
              <input
                type="radio"
                name={group}
                checked={bot.id === selected}
                onChange={() => {
                  onSelect(bot.id)
                }}
              />
              <span>{t('one', { username: bot.username, name: bot.name })}</span>
            </label>
          ))}
        </fieldset>
      )}
      {used.length > 0 && (
        <fieldset className="grid gap-2" data-testid="used-telegram-bots">
          <legend className="text-sm text-muted-foreground">{t('used')}</legend>
          {used.map((bot) => (
            <label key={bot.id} className="flex min-w-0 items-center gap-2 text-sm wrap-anywhere">
              <input
                type="radio"
                name={group}
                checked={bot.id === selected}
                onChange={() => {
                  onSelect(bot.id)
                }}
              />
              <span>{t('one', { username: bot.username, name: bot.name })}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          asChild
          variant={bots.length === 0 ? 'default' : 'outline'}
          className="h-auto min-h-9 whitespace-normal"
        >
          <a
            href={newBotUrl(manager, username, suggestedName)}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              telegram.expect(bots.map((bot) => bot.id))
              // The next bot gets another name, as Telegram takes each only once
              setTimeout(() => {
                setUsername(suggestedUsername())
              })
            }}
          >
            {t('make')}
          </a>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-9 whitespace-normal"
          aria-expanded={pasting}
          onClick={() => {
            setPasting(!pasting)
          }}
        >
          {t('have')}
        </Button>
      </div>
      {telegram.making && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('waiting')}
        </p>
      )}
      {telegram.making && telegram.overdue && (
        <p role="alert" className="text-sm">
          {t('nothing')}
        </p>
      )}
      {telegram.made !== undefined && (
        <p role="status" className="text-sm font-medium">
          {t('made')}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t('limit')}</p>
      {pasting && (
        <PasteToken
          onKept={(id) => {
            setPasting(false)
            onSelect(id)
            void telegram.read()
          }}
        />
      )}
    </div>
  )
}

function PasteToken({ onKept }: { onKept: (id: string) => void }): JSX.Element {
  const t = useTranslations('Bots.channels.connect.bot')
  const [api] = useState(() => createApiClient())
  const [token, setToken] = useState('')
  const form = useApiForm({
    schema: addTelegramBotSchema,
    send: (body) => api.POST('/account/telegram-bots', { body }),
    onSuccess: (_body, kept) => {
      setToken('')
      onKept(kept.id)
    }
  })
  return (
    <form
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({ token })
      }}
    >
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
      <SubmitButton pending={form.pending} label={t('keep')} pendingLabel={t('checking')} />
      <FormFailure failure={form.failure} />
    </form>
  )
}
