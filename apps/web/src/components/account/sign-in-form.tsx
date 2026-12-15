'use client'

import { API_ERROR_CODE, signInSchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { LOCALES } from '@/i18n/locales'
import { Link, useRouter } from '@/i18n/navigation'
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
import { SubmitButton } from './submit-button'
import { TextField } from './text-field'

/** The sign-in. A person who has not confirmed their email gets a new code and goes to confirm it. */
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

  const form = useApiForm({
    schema: signInSchema,
    send: (body) => api.POST('/session', { body }),
    // The person goes where they were going, in the language of their own account
    onSuccess: (_body, account) => {
      router.replace(next ?? AREA_PATH.Cabinet, {
        locale: LOCALES.find((known) => known === account.language) ?? locale
      })
    },
    onRefused: async (failure, body) => {
      if (failure !== API_ERROR_CODE.EmailNotConfirmed) return false
      await api.POST('/sign-up/resend', { body: { email: body.email } })
      router.push('/confirm-email')
      return true
    }
  })

  return (
    <AccountCard
      title={t('title')}
      footer={
        <>
          <Link href="/reset-password" className="underline">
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
      {notice === NOTICE.GoogleFailed && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {t('googleFailed')}
        </p>
      )}
      {google && <GoogleButton next={next} />}
      <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
        <FormStatus
          text={
            notice === null || notice === NOTICE.GoogleFailed
              ? null
              : t(notice === NOTICE.EmailConfirmed ? 'confirmed' : 'passwordChanged')
          }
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
        <FormFailure failure={form.failure} />
        <SubmitButton pending={form.pending} label={t('submit')} pendingLabel={t('pending')} />
      </form>
    </AccountCard>
  )
}
