import type { RequestSecretStatus } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SecretField } from '@/components/account/secret-field'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { unboundOrigins } from '@/lib/bots/items-draft'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'

/**
 * The value of one secret of the bot (I-196): written only, a saved one shown by its hint. What is typed is kept by the page, so that a test
 * can send it; the button saves it now, apart from the settings, since a value is never part of them.
 */
export function SecretValueField({
  botId,
  name,
  saved,
  origins,
  typed,
  onType,
  onSaved
}: {
  botId: string
  name: string
  saved: RequestSecretStatus | undefined
  /** The origins of the requests that use the secret: the value is given for them, and sent to no other (22.2). */
  origins: readonly string[]
  typed: string
  onType: (value: string) => void
  onSaved: (status: RequestSecretStatus) => void
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [api] = useState(() => createApiClient())
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const ready = typed.trim() !== ''
  const unbound = unboundOrigins(saved, origins)

  async function save(): Promise<void> {
    if (!ready || pending) return
    setPending(true)
    setFailure(null)
    try {
      const { data, error } = await api.PUT('/bots/{botId}/request-secrets/{name}', {
        params: { path: { botId, name } },
        body: { value: typed.trim(), origins: [...origins] }
      })
      if (data === undefined) setFailure(failureOf(error))
      else onSaved(data)
    } catch {
      setFailure(NETWORK_FAILURE)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      {unbound.length > 0 && (
        <p role="status" className="text-sm text-destructive" data-selectable>
          {t('secretOriginsMissing', { name, origins: unbound.join(', ') })}
        </p>
      )}
      <SecretField
        name={`secret-${name}`}
        label={t('secretValue', { name })}
        hint={`${saved === undefined ? t('secretUnset') : t('secretSaved', { hint: saved.hint })} ${t('secretValueHint')}`}
        value={typed}
        onChange={(event) => {
          onType(event.target.value)
        }}
        onKeyDown={(event) => {
          // Enter saves this value; it never sends the form of the settings
          if (event.key === 'Enter') {
            event.preventDefault()
            void save()
          }
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={!ready || pending}
        onClick={() => {
          void save()
        }}
      >
        <PendingLabel pending={pending} label={t('secretSave')} pendingLabel={t('secretSaving')} />
      </Button>
      <FormFailure failure={failure} />
    </div>
  )
}
