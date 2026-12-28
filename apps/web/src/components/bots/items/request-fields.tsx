import { API_METHOD, type ApiMethod, type RequestSecretStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SelectField } from '@/components/account/select-field'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import {
  type RequestDraft,
  secretNamesOfRequestDraft,
  type SecretOrigins,
  type SecretValues
} from '@/lib/bots/items-draft'
import { useOwnsKeys } from './owns-keys'
import { SecretValueField } from './secret-value-field'
import type { PartError } from './use-item-errors'

/** The secrets that a request uses: a value to give or to replace for each, and a word at once for those that have none. */
function SecretInputs({
  botId,
  request,
  saved,
  origins,
  typed,
  onType,
  onSaved
}: {
  botId: string
  request: RequestDraft
  saved: readonly RequestSecretStatus[]
  origins: SecretOrigins
  typed: SecretValues
  onType: (name: string, value: string) => void
  onSaved: (status: RequestSecretStatus) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const ownsKeys = useOwnsKeys()
  const names = secretNamesOfRequestDraft(request)
  const missing = names.filter((name) => !saved.some((secret) => secret.name === name))
  return (
    <>
      {missing.length > 0 && (
        <p role="status" className="text-sm text-destructive">
          {t('secretNeeded', { names: missing.join(', ') })} {t('secretMissing', { names: missing.join(', ') })}
        </p>
      )}
      {ownsKeys &&
        names.map((name) => (
          <SecretValueField
            key={name}
            botId={botId}
            name={name}
            saved={saved.find((secret) => secret.name === name)}
            origins={origins[name] ?? []}
            typed={typed[name] ?? ''}
            onType={(value) => {
              onType(name, value)
            }}
            onSaved={onSaved}
          />
        ))}
    </>
  )
}

/** The form of one request of an item to an outside API. */
export function RequestFields({
  botId,
  request,
  saved,
  origins,
  typed,
  errorOf,
  onType,
  onSaved,
  onChange
}: {
  botId: string
  request: RequestDraft
  saved: readonly RequestSecretStatus[]
  origins: SecretOrigins
  typed: SecretValues
  errorOf: PartError
  onType: (name: string, value: string) => void
  onSaved: (status: RequestSecretStatus) => void
  onChange: (request: RequestDraft) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const area = (name: 'query' | 'body' | 'headers'): JSX.Element => (
    <TextAreaField
      name={name}
      label={t(name === 'query' ? 'requestQuery' : name)}
      hint={t(`${name}Hint`)}
      value={request[name]}
      error={name === 'query' ? undefined : errorOf(name)}
      onChange={(event) => {
        onChange({ ...request, [name]: event.target.value })
      }}
    />
  )
  return (
    <div className="grid min-w-0 gap-4">
      <SelectField
        name="method"
        label={t('method')}
        value={request.method}
        onChange={(event) => {
          onChange({ ...request, method: event.target.value as ApiMethod })
        }}
      >
        {Object.values(API_METHOD).map((method) => (
          <option key={method} value={method}>
            {method}
          </option>
        ))}
      </SelectField>
      <TextField
        name="url"
        type="url"
        label={t('url')}
        hint={t('urlHint')}
        value={request.url}
        error={errorOf('url')}
        onChange={(event) => {
          onChange({ ...request, url: event.target.value })
        }}
      />
      {area('query')}
      {request.method === API_METHOD.Post && area('body')}
      {area('headers')}
      <SecretInputs
        botId={botId}
        request={request}
        saved={saved}
        origins={origins}
        typed={typed}
        onType={onType}
        onSaved={onSaved}
      />
    </div>
  )
}
