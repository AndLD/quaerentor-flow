'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Link } from '@/i18n/navigation'
import { AccountCard } from './account-card'
import { NewPasswordForm } from './new-password-form'
import { RequestResetForm } from './request-reset-form'

const STEP = { AskForCode: 'ask', SetPassword: 'set' } as const

/** The reset of a forgotten password in two steps on one page: the code is asked for, then it is given with the new password. */
export function ResetPasswordForm(): JSX.Element {
  const t = useTranslations('ResetPassword')
  const [step, setStep] = useState<(typeof STEP)[keyof typeof STEP]>(STEP.AskForCode)

  return (
    <AccountCard
      title={t('title')}
      lead={step === STEP.AskForCode ? t('askLead') : t('resetLead')}
      footer={
        <Link href="/sign-in" className="tap-line underline">
          {t('toSignIn')}
        </Link>
      }
    >
      {step === STEP.AskForCode ? (
        <RequestResetForm
          onSent={() => {
            setStep(STEP.SetPassword)
          }}
        />
      ) : (
        <NewPasswordForm />
      )}
    </AccountCard>
  )
}
