'use client'

import { forgotPasswordSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRememberedEmail } from '@/lib/remembered-email'
import { FormFailure } from './form-failure'
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'

/** The first step of a reset: the email, to which the code is sent. */
export function RequestResetForm({ onSent }: { onSent: () => void }): JSX.Element {
  const t = useTranslations('ResetPassword')
  const fields = useTranslations('Fields')
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useRememberedEmail()

  const form = useApiForm({
    schema: forgotPasswordSchema,
    send: (body) => api.POST('/password/forgot', { body }),
    onSuccess: onSent
  })

  return (
    <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
      <TextField
        name="email"
        type="email"
        autoComplete="email"
        label={fields('email.label')}
        error={form.invalid.includes('email') ? fields('email.error') : undefined}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
        }}
      />
      <FormFailure failure={form.failure} />
      <SubmitButton wide pending={form.pending} label={t('askSubmit')} pendingLabel={t('askPending')} />
    </form>
  )
}
