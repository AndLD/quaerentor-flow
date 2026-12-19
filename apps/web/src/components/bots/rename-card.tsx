'use client'

import { botNameSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The name of a bot. */
export function RenameCard({ botId, name }: { botId: string; name: string }): JSX.Element {
  const t = useTranslations('Bots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(false)

  const form = useApiForm({
    schema: botNameSchema,
    send: (body) => api.PATCH('/bots/{botId}', { params: { path: { botId } }, body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('rename.title')}>
      <form
        noValidate
        onSubmit={(event) => {
          setSaved(false)
          form.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        <TextField
          name="name"
          label={t('rename.label')}
          defaultValue={name}
          maxLength={100}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
        />
        <SubmitButton pending={form.pending} label={t('rename.save')} pendingLabel={t('rename.saving')} />
        <FormStatus text={saved ? t('rename.saved') : null} />
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
