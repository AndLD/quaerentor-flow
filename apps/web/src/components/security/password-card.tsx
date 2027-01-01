'use client'

import { changePasswordSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { SettingsCard } from '@/components/settings/settings-card'

/** The change of the password: the current one, so that a stolen session cannot take the account, and the new one. */
export function PasswordCard(): JSX.Element {
  const t = useTranslations('Security')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const form = useRef<HTMLFormElement>(null)
  const [saved, setSaved] = useState(false)

  const change = useApiForm({
    schema: changePasswordSchema,
    send: (body) => api.POST('/account/password', { body }),
    onSuccess: () => {
      // Neither password stays on the page
      form.current?.reset()
      setSaved(true)
      // The change ended the other sessions: the list of them on the page is read again
      router.refresh()
    }
  })

  return (
    <SettingsCard id="password" title={t('password.title')}>
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          setSaved(false)
          change.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        <TextField
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          label={t('password.currentLabel')}
          error={change.invalid.includes('currentPassword') ? fields('password.error') : undefined}
        />
        <TextField
          name="newPassword"
          type="password"
          autoComplete="new-password"
          label={t('password.newLabel')}
          hint={fields('newPassword.hint')}
          error={change.invalid.includes('newPassword') ? fields('newPassword.error') : undefined}
        />
        <SubmitButton pending={change.pending} label={t('password.submit')} pendingLabel={t('working')} />
        <FormStatus text={saved ? t('saved') : null} />
        <FormFailure failure={change.failure} />
      </form>
    </SettingsCard>
  )
}
