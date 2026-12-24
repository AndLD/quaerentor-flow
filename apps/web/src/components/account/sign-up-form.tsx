'use client'

import { API_ERROR_CODE, signUpSchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Link, useRouter } from '@/i18n/navigation'
import { ANALYTICS_EVENT, trackEvent } from '@/lib/analytics/events'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRememberedEmail } from '@/lib/remembered-email'
import { AccountCard } from './account-card'
import { EmailTakenHelp } from './email-taken-help'
import { FormFailure } from './form-failure'
import { GoogleButton } from './google-button'
import { SubmitButton } from './submit-button'
import { TermsLabel } from './terms-label'
import { TextField } from './text-field'

/** Making an account; the code that confirms its email goes to the address, and the next page asks for it. */
export function SignUpForm({ google = false }: { google?: boolean }): JSX.Element {
  const t = useTranslations('SignUp')
  const fields = useTranslations('Fields')
  const language = useLocale()
  const router = useRouter()
  const termsId = useId()
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useRememberedEmail()
  const [acceptsTerms, setAcceptsTerms] = useState(false)

  const form = useApiForm({
    schema: signUpSchema,
    send: (body) => api.POST('/sign-up', { body }),
    onSuccess: () => {
      trackEvent(ANALYTICS_EVENT.SignUpSubmitted)
      router.push('/confirm-email')
    }
  })

  return (
    <AccountCard
      title={t('title')}
      footer={
        <p>
          {t('hasAccount')}{' '}
          <Link href="/sign-in" className="underline">
            {t('signIn')}
          </Link>
        </p>
      }
    >
      {google && <GoogleButton />}
      <form
        noValidate
        onSubmit={form.submit((element) => ({ ...valuesOf(element), language, acceptsTerms }))}
        className="grid gap-4"
      >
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
        <TextField
          name="password"
          type="password"
          autoComplete="new-password"
          label={fields('newPassword.label')}
          hint={fields('newPassword.hint')}
          error={form.invalid.includes('password') ? fields('newPassword.error') : undefined}
        />
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id={termsId}
              checked={acceptsTerms}
              onCheckedChange={(checked) => {
                setAcceptsTerms(checked === true)
              }}
              aria-invalid={form.invalid.includes('acceptsTerms') ? true : undefined}
              aria-describedby={form.invalid.includes('acceptsTerms') ? `${termsId}-error` : undefined}
            />
            <Label htmlFor={termsId}>
              <TermsLabel />
            </Label>
          </div>
          {form.invalid.includes('acceptsTerms') && (
            <p id={`${termsId}-error`} className="text-sm text-destructive">
              {fields('terms.error')}
            </p>
          )}
        </div>
        <FormFailure failure={form.failure} />
        {form.failure === API_ERROR_CODE.EmailTaken && <EmailTakenHelp />}
        <SubmitButton wide pending={form.pending} label={t('submit')} pendingLabel={t('pending')} />
      </form>
    </AccountCard>
  )
}
