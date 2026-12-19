'use client'

import { forgotPasswordSchema, resetPasswordSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRememberedEmail } from '@/lib/remembered-email'
import { NOTICE } from '@/lib/session/notice'
import { FormFailure } from './form-failure'
import { FormStatus } from './form-status'
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'
import { PendingLabel } from '@/components/account/pending-label'

/** The second step of a reset: the code of the email with the new password, and a new code for a person who did not get it. */
export function NewPasswordForm(): JSX.Element {
  const t = useTranslations('ResetPassword')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useRememberedEmail()

  const reset = useApiForm({
    schema: resetPasswordSchema,
    send: (body) => api.POST('/password/reset', { body }),
    onSuccess: () => {
      router.push(`/sign-in?notice=${NOTICE.PasswordChanged}`)
    }
  })
  const resend = useApiForm({
    schema: forgotPasswordSchema,
    send: (body) => api.POST('/password/forgot', { body }),
    onSuccess: () => undefined
  })

  return (
    <form noValidate onSubmit={reset.submit(valuesOf)} className="grid gap-4">
      <FormStatus text={t('sent')} />
      <TextField
        name="email"
        type="email"
        autoComplete="email"
        label={fields('email.label')}
        error={reset.invalid.includes('email') || resend.invalid.includes('email') ? fields('email.error') : undefined}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
        }}
      />
      <TextField
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        label={fields('code.label')}
        hint={fields('code.hint')}
        error={reset.invalid.includes('code') ? fields('code.error') : undefined}
      />
      <TextField
        name="password"
        type="password"
        autoComplete="new-password"
        label={fields('newPassword.label')}
        hint={fields('newPassword.hint')}
        error={reset.invalid.includes('password') ? fields('newPassword.error') : undefined}
      />
      <FormFailure failure={reset.failure ?? resend.failure} />
      <SubmitButton wide pending={reset.pending} label={t('submit')} pendingLabel={t('pending')} />
      <Button
        type="button"
        variant="outline"
        disabled={resend.pending}
        onClick={() => {
          void resend.run({ email })
        }}
      >
        <PendingLabel pending={resend.pending} label={t('resend')} pendingLabel={t('resending')} />
      </Button>
    </form>
  )
}
