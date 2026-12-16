import { API_METHOD, type ApiMethod, type RequestSecretStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SelectField } from '@/components/account/select-field'
import { TextAreaField } from '@/components/account/text-area-field'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { type RequestDraft, secretNameOf, type SecretValues } from '@/lib/bots/items-draft'
import { linesOf } from '@/lib/forms/lines'
import type { PartError } from './use-item-errors'

/** The keys of the headers that a request names as secret: written only, a saved one shown by its hint. */
function SecretInputs({
  itemKey,
  request,
  saved,
  typed,
  onType
}: {
  itemKey: string
  request: RequestDraft
  saved: readonly RequestSecretStatus[]
  typed: SecretValues
  onType: (name: string, value: string) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  return (
    <>
      {linesOf(request.secretHeaders).map((header) => {
        const name = secretNameOf(itemKey, request.id, header)
        const hint = saved.find((secret) => secret.name === name)?.hint
        return (
          <TextField
            key={name}
            name="secret"
            type="password"
            autoComplete="off"
            label={t('secret', { header })}
            hint={hint === undefined ? t('secretUnset') : t('secretSaved', { hint })}
            value={typed[name] ?? ''}
            onChange={(event) => {
              onType(name, event.target.value)
            }}
          />
        )
      })}
    </>
  )
}

/** One request of an item to an outside API. */
export function RequestFields({
  itemKey,
  request,
  number,
  removable,
  saved,
  typed,
  errorOf,
  onType,
  onChange,
  onRemove
}: {
  itemKey: string
  request: RequestDraft
  number: number
  removable: boolean
  saved: readonly RequestSecretStatus[]
  typed: SecretValues
  errorOf: PartError
  onType: (name: string, value: string) => void
  onChange: (request: RequestDraft) => void
  onRemove: () => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const area = (name: 'query' | 'body' | 'headers' | 'secretHeaders'): JSX.Element => (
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
    <fieldset className="grid min-w-0 gap-4 border-l-2 pl-4">
      <legend className="mb-2 text-sm font-medium">{t('request', { number })}</legend>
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
      {area('secretHeaders')}
      <SecretInputs itemKey={itemKey} request={request} saved={saved} typed={typed} onType={onType} />
      {removable && (
        <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={onRemove}>
          {t('removeRequest', { number })}
        </Button>
      )}
    </fieldset>
  )
}
