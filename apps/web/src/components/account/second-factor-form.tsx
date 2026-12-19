import { type Account, API_ERROR_CODE, authenticatorCodeSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { FormFailure } from './form-failure'
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'

/** The second step of a sign-in: the code of the person's authenticator app (task 12.17). A wait that is over begins again at the password. */
export function SecondFactorForm({
  onSignedIn,
  onExpired
}: {
  onSignedIn: (account: Pick<Account, 'language'>) => void
  onExpired: () => void
}): JSX.Element {
  const t = useTranslations('SignIn')
  const fields = useTranslations('Fields')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: authenticatorCodeSchema,
    send: (body) => api.POST('/session/second-factor', { body }),
    onSuccess: (_body, account) => {
      onSignedIn(account)
    },
    onRefused: (failure) => {
      if (failure !== API_ERROR_CODE.SignInExpired) return false
      onExpired()
      return true
    }
  })

  return (
    <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
      <TextField
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        autoFocus
        label={fields('authenticatorCode.label')}
        hint={fields('authenticatorCode.hint')}
        error={form.invalid.includes('code') ? fields('code.error') : undefined}
      />
      <FormFailure failure={form.failure} />
      <SubmitButton wide pending={form.pending} label={t('submit')} pendingLabel={t('pending')} />
    </form>
  )
}
