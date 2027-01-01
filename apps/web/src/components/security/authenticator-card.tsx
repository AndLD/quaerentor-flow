'use client'

import { authenticatorCodeSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { authenticatorUriOf, groupedSecret } from '@/lib/security/authenticator-uri'
import { PasswordProofForm } from './password-proof-form'
import { QrCode } from './qr-code'

/** The secret of the app being added, as a QR code and as text, and its first code, which turns the multi-factor sign-in on. */
function NewAuthenticator({
  email,
  secret,
  onDone,
  onCancel
}: {
  email: string
  secret: string
  onDone: () => void
  onCancel: () => void
}): JSX.Element {
  const t = useTranslations('Security')
  const common = useTranslations('Common')
  const fields = useTranslations('Fields')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: authenticatorCodeSchema,
    send: (body) => api.POST('/account/authenticator/confirm', { body }),
    onSuccess: onDone
  })
  return (
    <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
      <p className="text-sm">{t('authenticator.scan')}</p>
      <QrCode text={authenticatorUriOf({ service: common('appName'), email, secret })} label={t('authenticator.qr')} />
      <p className="text-sm">
        {t('authenticator.byHand')}{' '}
        <code data-selectable className="font-mono break-words select-all">
          {groupedSecret(secret)}
        </code>
      </p>
      <TextField
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        label={fields('authenticatorCode.label')}
        hint={fields('authenticatorCode.hint')}
        error={form.invalid.includes('code') ? fields('code.error') : undefined}
      />
      <SubmitButton pending={form.pending} label={t('authenticator.confirm')} pendingLabel={t('working')} />
      <Button type="button" variant="outline" onClick={onCancel}>
        {t('cancel')}
      </Button>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** The authenticator app of the account (task 12.17): turned on with its QR code and first code, and off, both for the password. */
export function AuthenticatorCard({
  email,
  on,
  password
}: {
  email: string | null
  on: boolean
  /** Whether the account has a password: a sign-in with Google alone asks for no second factor here. */
  password: boolean
}): JSX.Element {
  const t = useTranslations('Security')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [secret, setSecret] = useState<string | null>(null)
  const [done, setDone] = useState<'on' | 'off' | null>(null)

  const finish = (state: 'on' | 'off'): void => {
    setSecret(null)
    setDone(state)
    router.refresh()
  }

  function content(): JSX.Element {
    if (!password) return <p className="text-sm">{t('authenticator.needsPassword')}</p>
    if (on) {
      return (
        <PasswordProofForm
          label={t('authenticator.turnOff')}
          send={(body) => api.POST('/account/authenticator/off', { body })}
          onSuccess={() => {
            finish('off')
          }}
        />
      )
    }
    if (secret === null) {
      return (
        <PasswordProofForm
          label={t('authenticator.turnOn')}
          send={(body) => api.POST('/account/authenticator', { body })}
          onSuccess={(answer) => {
            setDone(null)
            setSecret(answer.secret)
          }}
        />
      )
    }
    return (
      <NewAuthenticator
        email={email ?? ''}
        secret={secret}
        onDone={() => {
          finish('on')
        }}
        onCancel={() => {
          setSecret(null)
        }}
      />
    )
  }

  return (
    <SettingsCard id="authenticator" title={t('authenticator.title')} lead={t('authenticator.lead')}>
      {password && <p>{t(on ? 'authenticator.isOn' : 'authenticator.isOff')}</p>}
      <FormStatus text={done === null ? null : t(`authenticator.done.${done}`)} />
      {content()}
    </SettingsCard>
  )
}
