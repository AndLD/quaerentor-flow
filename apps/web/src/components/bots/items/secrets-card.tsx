import { type RequestSecretStatus, SECRET_NAME } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SecretField, SecretNameField } from '@/components/account/secret-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import type { SecretOrigins, SecretValues } from '@/lib/bots/items-draft'
import { SecretValueField } from './secret-value-field'

/** What a page says of where a secret is used: the places, each as the item's legend and the request's number name them. */
export type SecretPlaces = Readonly<Record<string, readonly string[]>>

/** One secret: its value to give or to replace, where it is used, and the way to take it away once no request uses it. */
function SecretRow({
  botId,
  name,
  saved,
  places,
  origins,
  typed,
  onType,
  onSaved,
  onRemoved
}: {
  botId: string
  name: string
  saved: RequestSecretStatus | undefined
  places: readonly string[]
  origins: readonly string[]
  typed: string
  onType: (value: string) => void
  onSaved: (status: RequestSecretStatus) => void
  onRemoved: (name: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [api] = useState(() => createApiClient())
  const [failure, setFailure] = useState<Failure | null>(null)
  const used = places.length > 0

  async function remove(): Promise<void> {
    setFailure(null)
    try {
      const { data, error } = await api.DELETE('/bots/{botId}/request-secrets/{name}', {
        params: { path: { botId, name } }
      })
      if (data === undefined) setFailure(failureOf(error))
      else onRemoved(name)
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }

  return (
    <li className="grid min-w-0 gap-2 rounded-md border p-3">
      <p className="font-medium break-all">
        <code>{`{secret:${name}}`}</code>
      </p>
      <p className="text-sm text-muted-foreground" data-selectable>
        {used ? t('secretUsedBy', { places: places.join('; ') }) : t('secretUnused')}
      </p>
      {used && saved === undefined && (
        <p role="status" className="text-sm text-destructive">
          {t('secretMissing', { names: name })}
        </p>
      )}
      <SecretValueField
        botId={botId}
        name={name}
        saved={saved}
        origins={origins}
        typed={typed}
        onType={onType}
        onSaved={onSaved}
      />
      {saved !== undefined && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={used}
            onClick={() => {
              void remove()
            }}
          >
            {t('secretRemove', { name })}
          </Button>
          {used && <span className="text-sm text-muted-foreground">{t('secretKept')}</span>}
        </div>
      )}
      <FormFailure failure={failure} />
    </li>
  )
}

/** One secret as a guest sees it: its name, where it is used, and the addresses it is given for; never a value, and nothing to press. */
function GuestSecretRow({
  name,
  saved,
  places
}: {
  name: string
  saved: RequestSecretStatus | undefined
  places: readonly string[]
}): JSX.Element {
  const t = useTranslations('Bots.items')
  return (
    <li className="grid min-w-0 gap-1 rounded-md border p-3 text-sm">
      <p className="font-medium break-all">
        <code>{`{secret:${name}}`}</code>
      </p>
      <p className="text-muted-foreground" data-selectable>
        {places.length > 0 ? t('secretUsedBy', { places: places.join('; ') }) : t('secretUnused')}
      </p>
      <p data-selectable className="break-all">
        {saved === undefined
          ? t('secretUnset')
          : saved.origins.length === 0
            ? t('secretGivenForNone')
            : t('secretGivenFor', { origins: saved.origins.join(', ') })}
      </p>
      {saved !== undefined && saved.unbound.length > 0 && (
        <p role="status" className="text-destructive break-all" data-selectable>
          {t('secretOriginsMissingGuest', { name, origins: saved.unbound.join(', ') })}
        </p>
      )}
    </li>
  )
}

/** The form that gives a new name its value. */
function NewSecret({
  botId,
  known,
  origins,
  onSaved,
  onType
}: {
  botId: string
  /** The names that have a row of their own above: a value is given there, where a new address is confirmed. */
  known: ReadonlySet<string>
  /** The origins of the requests that use each name: a new name that no request uses yet is given for none, and asked again once one does (22.2). */
  origins: SecretOrigins
  onSaved: (status: RequestSecretStatus) => void
  onType: (name: string, value: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [failure, setFailure] = useState<Failure | null>(null)

  async function add(): Promise<void> {
    setFailure(null)
    if (!SECRET_NAME.test(name) || value.trim() === '' || known.has(name)) {
      setFailure(API_ERROR_CODE.ValidationFailed)
      return
    }
    try {
      const { data, error } = await api.PUT('/bots/{botId}/request-secrets/{name}', {
        params: { path: { botId, name } },
        body: { value: value.trim(), origins: [...(origins[name] ?? [])] }
      })
      if (data === undefined) {
        setFailure(failureOf(error))
        return
      }
      onType(name, value.trim())
      onSaved(data)
      setName('')
      setValue('')
    } catch {
      setFailure(NETWORK_FAILURE)
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <SecretNameField
        name="secret-name"
        label={t('secretName')}
        hint={t('secretNameHint')}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault()
        }}
      />
      <SecretField
        name="secret-new-value"
        label={t('secretValue', { name: name === '' ? '…' : name })}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void add()
          }
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => {
          void add()
        }}
      >
        {t('secretAdd')}
      </Button>
      <FormFailure failure={failure} />
    </div>
  )
}

/**
 * The secrets of a bot's data requests (I-196): every name that a request of the form uses or that has a value, each with where it is used.
 * A value is saved at once, apart from the settings; the settings hold the names only.
 */
export function SecretsCard({
  botId,
  canGive = true,
  saved,
  places,
  origins,
  typed,
  onType,
  onSaved,
  onRemoved
}: {
  botId: string
  /** The visitor is the owner, who alone gives and takes away a key; a guest sees where each is given for (task 22.4). */
  canGive?: boolean
  saved: readonly RequestSecretStatus[]
  places: SecretPlaces
  origins: SecretOrigins
  typed: SecretValues
  onType: (name: string, value: string) => void
  onSaved: (status: RequestSecretStatus) => void
  onRemoved: (name: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const names = [...new Set([...saved.map((secret) => secret.name), ...Object.keys(places)])].sort()
  return (
    <SettingsCard title={t('secretsTitle')} lead={t('secretsLead')}>
      {names.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('secretsEmpty')}</p>
      ) : (
        <ul className="grid min-w-0 gap-3">
          {names.map((name) =>
            canGive ? (
              <SecretRow
                key={name}
                botId={botId}
                name={name}
                saved={saved.find((secret) => secret.name === name)}
                places={places[name] ?? []}
                origins={origins[name] ?? []}
                typed={typed[name] ?? ''}
                onType={(value) => {
                  onType(name, value)
                }}
                onSaved={onSaved}
                onRemoved={onRemoved}
              />
            ) : (
              <GuestSecretRow
                key={name}
                name={name}
                saved={saved.find((secret) => secret.name === name)}
                places={places[name] ?? []}
              />
            )
          )}
        </ul>
      )}
      {canGive ? (
        <NewSecret botId={botId} known={new Set(names)} origins={origins} onSaved={onSaved} onType={onType} />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="keys-owner-only">
          {t('secretsOwnerOnly')}
        </p>
      )}
    </SettingsCard>
  )
}
