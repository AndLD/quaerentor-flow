import { type BotSourceList, LIBRARY_KIND, type OwnSource, ownSourceSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import type { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const EMPTY: OwnSource = { kind: LIBRARY_KIND.Feed, address: '', name: '', private: false }

/** A source of the user's own, added to the bot and to the library: private, or shared without their name. */
export function OwnSourceCard({
  botId,
  api,
  onAdded
}: {
  botId: string
  api: ReturnType<typeof createApiClient>
  onAdded: (list: BotSourceList) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources.add')
  const privateId = useId()
  const [source, setSource] = useState<OwnSource>(EMPTY)
  const [added, setAdded] = useState<string | null>(null)

  const form = useApiForm({
    schema: ownSourceSchema,
    send: (body) => api.POST('/bots/{botId}/sources', { params: { path: { botId } }, body }),
    onSuccess: (body, list) => {
      setSource({ ...EMPTY, kind: body.kind })
      setAdded(body.name)
      onAdded(list)
    }
  })
  const change = (changed: Partial<OwnSource>): void => {
    setAdded(null)
    setSource({ ...source, ...changed })
  }

  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          setAdded(null)
          void form.run(source)
        }}
      >
        <SelectField
          name="kind"
          label={t('kind')}
          hint={t(`kindHint.${source.kind}`)}
          value={source.kind}
          onChange={(event) => {
            change({ kind: event.target.value as OwnSource['kind'] })
          }}
        >
          <option value={LIBRARY_KIND.Feed}>{t('feed')}</option>
          <option value={LIBRARY_KIND.Outlet}>{t('site')}</option>
        </SelectField>
        <TextField
          name="address"
          label={t(`address.${source.kind}`)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={source.address}
          error={form.invalid.includes('address') ? t(`addressError.${source.kind}`) : undefined}
          onChange={(event) => {
            change({ address: event.target.value })
          }}
        />
        <TextField
          name="name"
          label={t('name')}
          value={source.name}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
          onChange={(event) => {
            change({ name: event.target.value })
          }}
        />
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
          <Checkbox
            id={privateId}
            checked={source.private}
            aria-describedby={`${privateId}-hint`}
            onCheckedChange={(checked) => {
              change({ private: checked === true })
            }}
          />
          <Label htmlFor={privateId}>{t('private')}</Label>
          <p id={`${privateId}-hint`} className="col-start-2 text-sm text-muted-foreground">
            {t('privateHint')}
          </p>
        </div>
        <SubmitButton pending={form.pending} label={t('submit')} pendingLabel={t('adding')} />
        <FormStatus text={added === null ? null : t('added', { name: added })} />
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
