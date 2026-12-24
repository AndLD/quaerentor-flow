'use client'

import { API_KEY_STATE, type ApiKeyProvider, type ApiKeyStatus, apiKeySchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'

interface KeyCardProps {
  readonly provider: ApiKeyProvider
  /** The provider's own name, the same in every language. */
  readonly name: string
  /** The provider's page where a key is made. */
  readonly keysUrl: string
  readonly status: ApiKeyStatus | null
  /** The bots that have a key of this provider of their own, so do not use this one (I-188). */
  readonly ownedBy?: readonly { readonly botId: string; readonly name: string }[]
}

/** One provider's key: what is kept of it, a new one, and its deletion. */
export function KeyCard({ provider, name, keysUrl, status: read, ownedBy = [] }: KeyCardProps): JSX.Element {
  const t = useTranslations('Keys')
  const [status, setStatus] = useState(read)
  return (
    <SettingsCard title={name} lead={t(`about.${provider}`)}>
      {status === null ? (
        <p className="text-sm">{t('none')}</p>
      ) : (
        <div className="grid gap-1 text-sm">
          <p>{t('kept', { hint: status.hint })}</p>
          <p className={status.state === API_KEY_STATE.Invalid ? 'text-destructive' : 'text-muted-foreground'}>
            {t(`state.${status.state}`)}
          </p>
        </div>
      )}
      {ownedBy.length > 0 && (
        <div className="grid gap-1 text-sm">
          <p>{t('ownedBy')}</p>
          <ul className="grid gap-1">
            {ownedBy.map((bot) => (
              <li key={bot.botId}>
                <Link
                  href={`/app/bots/${bot.botId}/keys`}
                  data-selectable
                  className="tap-line wrap-anywhere underline underline-offset-4"
                >
                  {bot.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <a
        href={keysUrl}
        target="_blank"
        rel="noreferrer"
        className="tap-line w-fit text-sm underline underline-offset-4"
      >
        {t('make', { name })}
      </a>
      <KeyForm provider={provider} name={name} replaces={status !== null} onSaved={setStatus} />
      {status !== null && (
        <DeleteKey
          provider={provider}
          name={name}
          onDeleted={() => {
            setStatus(null)
          }}
        />
      )}
    </SettingsCard>
  )
}

/** The form of a key: the account's, or a bot's own when `botId` is given (I-188). */
export function KeyForm({
  provider,
  name,
  replaces,
  onSaved,
  botId
}: {
  provider: ApiKeyProvider
  name: string
  replaces: boolean
  onSaved: (status: ApiKeyStatus) => void
  botId?: string
}): JSX.Element {
  const t = useTranslations('Keys')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState(false)

  const form = useApiForm({
    schema: apiKeySchema,
    send: (body) =>
      botId === undefined
        ? api.PUT('/account/keys/{provider}', { params: { path: { provider } }, body })
        : api.PUT('/bots/{botId}/keys/{provider}', { params: { path: { botId, provider } }, body }),
    onSuccess: (_body, status) => {
      setKey('')
      setSaved(true)
      onSaved(status)
      router.refresh()
    }
  })

  return (
    <form
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run({ key })
      }}
    >
      <TextField
        name="key"
        type="password"
        label={t(replaces ? 'newKey' : 'key', { name })}
        autoComplete="off"
        value={key}
        error={form.invalid.includes('key') ? t('keyError') : undefined}
        onChange={(event) => {
          setKey(event.target.value)
        }}
      />
      <SubmitButton pending={form.pending} label={t('save', { name })} pendingLabel={t('checking')} />
      <FormStatus text={saved ? t('saved') : null} />
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** The deletion of a key, the account's or a bot's own, which asks to be confirmed before it sends anything. */
export function DeleteKey({
  provider,
  name,
  onDeleted,
  botId
}: {
  provider: ApiKeyProvider
  name: string
  onDeleted: () => void
  botId?: string
}): JSX.Element {
  const t = useTranslations(botId === undefined ? 'Keys.delete' : 'Keys.bot.delete')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [confirming, setConfirming] = useState(false)

  const form = useApiForm({
    schema: z.object({}),
    send: () =>
      botId === undefined
        ? api.DELETE('/account/keys/{provider}', { params: { path: { provider } } })
        : api.DELETE('/bots/{botId}/keys/{provider}', { params: { path: { botId, provider } } }),
    onSuccess: () => {
      setConfirming(false)
      onDeleted()
      router.refresh()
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
        {t('button', { name })}
      </Button>
    )
  }
  return (
    <div role="group" aria-label={t('confirm', { name })} className="grid gap-3">
      <p className="text-sm">{t('confirm', { name })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="border-destructive text-destructive"
          disabled={form.pending}
          onClick={() => void form.run({})}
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
