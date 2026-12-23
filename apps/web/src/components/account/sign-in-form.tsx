'use client'

import { type Account, API_ERROR_CODE, ERASURE_DELAY_DAYS, signInSchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { LOCALES } from '@/i18n/locales'
import { Link, useRouter } from '@/i18n/navigation'
import { ANALYTICS_EVENT, trackEvent } from '@/lib/analytics/events'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useRememberedEmail } from '@/lib/remembered-email'
import { AREA_PATH } from '@/lib/session/areas'
import { NOTICE, type Notice } from '@/lib/session/notice'
import { AccountCard } from './account-card'
import { FormFailure } from './form-failure'
import { FormStatus } from './form-status'
import { GoogleButton } from './google-button'
import { SecondFactorForm } from './second-factor-form'
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'

/** Where the sign-in is: at the password, at the code of the authenticator app, or at the password again after the wait for the code ended. */
type Step = 'password' | 'code' | 'expired'

/**
 * The sign-in. A person who has not confirmed their email gets a new code and goes to confirm it, and one with an authenticator app gives its
 * code after the password.
 */
export function SignInForm({
  next,
  notice,
  google = false
}: {
  next: string | null
  notice: Notice | null
  google?: boolean
}): JSX.Element {
  const t = useTranslations('SignIn')
  const fields = useTranslations('Fields')
  const locale = useLocale()
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [email, setEmail] = useRememberedEmail()
  const [step, setStep] = useState<Step>('password')

  // The person goes where they were going, in the language of their own account
  const enter = (account: Pick<Account, 'language'>): void => {
    trackEvent(ANALYTICS_EVENT.SignedIn)
    router.replace(next ?? AREA_PATH.Cabinet, {
      locale: LOCALES.find((known) => known === account.language) ?? locale
    })
  }

  const form = useApiForm({
    schema: signInSchema,
    send: (body) => api.POST('/session', { body }),
    onSuccess: (_body, account) => {
      enter(account)
    },
    onRefused: async (failure, body) => {
      if (failure === API_ERROR_CODE.SecondFactorNeeded) {
        setStep('code')
        return true
      }
      setStep('password')
      if (failure !== API_ERROR_CODE.EmailNotConfirmed) return false
      await api.POST('/sign-up/resend', { body: { email: body.email } })
      router.push('/confirm-email')
      return true
    }
  })

  if (step === 'code') {
    return (
      <AccountCard
        title={t('codeTitle')}
        lead={t('codeLead')}
        footer={
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setStep('password')
            }}
          >
            {t('codeBack')}
          </Button>
        }
      >
        <SecondFactorForm
          onSignedIn={enter}
          onExpired={() => {
            setStep('expired')
          }}
        />
      </AccountCard>
    )
  }

  return (
    <AccountCard
      title={t('title')}
      footer={
        <>
          <Link href="/reset-password" className="tap-line underline">
            {t('forgot')}
          </Link>
          <p>
            {t('noAccount')}{' '}
            <Link href="/sign-up" className="underline">
              {t('signUp')}
            </Link>
          </p>
        </>
      }
    >
      {(notice === NOTICE.GoogleFailed || notice === NOTICE.GoogleUnlinked) && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {t(notice === NOTICE.GoogleFailed ? 'googleFailed' : 'googleUnlinked')}
        </p>
      )}
      {google && <GoogleButton next={next} />}
      <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
        <FormStatus text={notice === NOTICE.EmailConfirmed ? t('confirmed') : null} />
        <FormStatus text={notice === NOTICE.PasswordChanged ? t('passwordChanged') : null} />
        <FormStatus
          text={notice === NOTICE.DeletionScheduled ? t('deletionScheduled', { days: ERASURE_DELAY_DAYS }) : null}
        />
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
          autoComplete="current-password"
          label={fields('password.label')}
          error={form.invalid.includes('password') ? fields('password.error') : undefined}
        />
        <FormFailure failure={form.failure ?? (step === 'expired' ? API_ERROR_CODE.SignInExpired : null)} />
        <SubmitButton wide pending={form.pending} label={t('submit')} pendingLabel={t('pending')} />
      </form>
    </AccountCard>
  )
}
