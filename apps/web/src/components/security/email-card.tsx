'use client'

import { changeEmailSchema, confirmEmailChangeSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { SettingsCard } from '@/components/settings/settings-card'

/** The user's email, and its change in two steps: the new address, then the code the identity provider sent to it. */
export function EmailCard({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Security')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  // The address a code was sent to, while the code is waited for
  const [asked, setAsked] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const request = useApiForm({
    schema: changeEmailSchema,
    send: (body) => api.POST('/account/email', { body }),
    onSuccess: (body) => {
      setSaved(false)
      setAsked(body.email)
    }
  })
  const confirm = useApiForm({
    schema: confirmEmailChangeSchema,
    send: (body) => api.POST('/account/email/confirm', { body }),
    onSuccess: () => {
      setAsked(null)
      setSaved(true)
      router.refresh()
    }
  })

  return (
    <SettingsCard title={t('email.title')}>
      {email !== null && (
        <p data-selectable className="text-sm break-words">
          {t('email.current', { email })}
        </p>
      )}
      {asked === null ? (
        <form noValidate onSubmit={request.submit(valuesOf)} className="grid gap-4">
          <TextField
            name="email"
            type="email"
            autoComplete="email"
            label={t('email.newLabel')}
            error={request.invalid.includes('email') ? fields('email.error') : undefined}
          />
          <TextField
            name="password"
            type="password"
            autoComplete="current-password"
            label={t('email.passwordLabel')}
            hint={t('email.passwordHint')}
            error={request.invalid.includes('password') ? fields('password.error') : undefined}
          />
          <SubmitButton pending={request.pending} label={t('email.submit')} pendingLabel={t('working')} />
          <FormStatus text={saved ? t('saved') : null} />
          <FormFailure failure={request.failure} />
        </form>
      ) : (
        <form noValidate onSubmit={confirm.submit(valuesOf)} className="grid gap-4">
          <FormStatus text={t('email.sent', { email: asked })} />
          <TextField
            name="code"
            autoComplete="one-time-code"
            inputMode="numeric"
            label={fields('code.label')}
            hint={fields('code.hint')}
            error={confirm.invalid.includes('code') ? fields('code.error') : undefined}
          />
          <SubmitButton pending={confirm.pending} label={t('email.confirm')} pendingLabel={t('email.confirming')} />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setAsked(null)
            }}
          >
            {t('email.another')}
          </Button>
          <FormFailure failure={confirm.failure} />
        </form>
      )}
    </SettingsCard>
  )
}
