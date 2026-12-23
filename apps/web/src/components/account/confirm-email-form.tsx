'use client'

import { confirmSignUpSchema, resendConfirmationSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { ANALYTICS_EVENT, trackEvent } from '@/lib/analytics/events'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRememberedEmail } from '@/lib/remembered-email'
import { NOTICE } from '@/lib/session/notice'
import { AccountCard } from './account-card'
import { FormFailure } from './form-failure'
import { FormStatus } from './form-status'
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'
import { PendingLabel } from '@/components/account/pending-label'

/** The code that confirms an email, and a new one for a person who did not get it. */
export function ConfirmEmailForm(): JSX.Element {
  const t = useTranslations('ConfirmEmail')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useRememberedEmail()
  const [resent, setResent] = useState(false)

  const confirm = useApiForm({
    schema: confirmSignUpSchema,
    send: (body) => api.POST('/sign-up/confirm', { body }),
    onSuccess: () => {
      trackEvent(ANALYTICS_EVENT.EmailConfirmed)
      router.push(`/sign-in?notice=${NOTICE.EmailConfirmed}`)
    }
  })
  const resend = useApiForm({
    schema: resendConfirmationSchema,
    send: (body) => api.POST('/sign-up/resend', { body }),
    onSuccess: () => {
      setResent(true)
    }
  })

  return (
    <AccountCard
      title={t('title')}
      lead={t('lead')}
      footer={
        <Link href="/sign-in" className="tap-line underline">
          {t('toSignIn')}
        </Link>
      }
    >
      <form noValidate onSubmit={confirm.submit(valuesOf)} className="grid gap-4">
        <TextField
          name="email"
          type="email"
          autoComplete="email"
          label={fields('email.label')}
          error={
            confirm.invalid.includes('email') || resend.invalid.includes('email') ? fields('email.error') : undefined
          }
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
          error={confirm.invalid.includes('code') ? fields('code.error') : undefined}
        />
        <FormStatus text={resent ? t('resent') : null} />
        <FormFailure failure={confirm.failure ?? resend.failure} />
        <SubmitButton wide pending={confirm.pending} label={t('submit')} pendingLabel={t('pending')} />
        <Button
          type="button"
          variant="outline"
          disabled={resend.pending}
          onClick={() => {
            setResent(false)
            void resend.run({ email })
          }}
        >
          <PendingLabel pending={resend.pending} label={t('resend')} pendingLabel={t('resending')} />
        </Button>
      </form>
    </AccountCard>
  )
}
