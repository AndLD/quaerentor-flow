'use client'

import { type AccountSecurity, addPasswordSchema } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { GoogleMark } from '@/components/account/google-mark'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { LINK_NOTICE, type LinkNotice } from '@/lib/session/notice'

/** The first password of an account made with Google. */
function AddPassword({ onAdded }: { onAdded: () => void }): JSX.Element {
  const t = useTranslations('Security')
  const fields = useTranslations('Fields')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: addPasswordSchema,
    send: (body) => api.POST('/account/sign-in-methods/password', { body }),
    onSuccess: onAdded
  })
  return (
    <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
      <p className="text-sm">{t('methods.noPassword')}</p>
      <TextField
        name="password"
        type="password"
        autoComplete="new-password"
        label={t('methods.newPassword')}
        hint={fields('newPassword.hint')}
        error={form.invalid.includes('password') ? fields('newPassword.error') : undefined}
      />
      <SubmitButton pending={form.pending} label={t('methods.addPassword')} pendingLabel={t('working')} />
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** Google turned off for the account; the only way in stays on. */
function UnlinkGoogle({ only, onUnlinked }: { only: boolean; onUnlinked: () => void }): JSX.Element {
  const t = useTranslations('Security')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/account/sign-in-methods/google'),
    onSuccess: onUnlinked
  })
  return (
    <>
      <Button
        variant="outline"
        className="w-fit"
        disabled={only || form.pending}
        onClick={() => {
          void form.run({})
        }}
      >
        {form.pending ? t('working') : t('methods.unlinkGoogle')}
      </Button>
      <p className="text-sm text-muted-foreground">{t(only ? 'methods.onlyGoogle' : 'methods.unlinkHint')}</p>
      <FormFailure failure={form.failure} />
    </>
  )
}

/** The ways into the account (task 12.17): the password, and Google linked or not, with what came of a linking. */
export function MethodsCard({
  password,
  google,
  notice
}: Pick<AccountSecurity, 'password' | 'google'> & { notice: LinkNotice | null }): JSX.Element {
  const t = useTranslations('Security')
  const locale = useLocale()
  const router = useRouter()
  const [done, setDone] = useState<'passwordAdded' | 'googleUnlinked' | null>(null)

  const finish = (what: 'passwordAdded' | 'googleUnlinked'): void => {
    setDone(what)
    router.refresh()
  }
  const linked = done === null && notice === LINK_NOTICE.Linked ? t('methods.googleLinked') : null

  return (
    <SettingsCard title={t('methods.title')} lead={t('methods.lead')}>
      <FormStatus text={done === null ? linked : t(`methods.${done}`)} />
      {done === null && notice !== null && notice !== LINK_NOTICE.Linked && (
        <p role="alert" className="text-sm text-destructive">
          {t(notice === LINK_NOTICE.OtherAccount ? 'methods.otherAccount' : 'methods.linkFailed')}
        </p>
      )}
      <div className="grid gap-3">
        <h3 className="font-medium">{t('methods.password')}</h3>
        {password ? (
          <p className="text-sm">{t('methods.hasPassword')}</p>
        ) : (
          <AddPassword
            onAdded={() => {
              finish('passwordAdded')
            }}
          />
        )}
      </div>
      {google.available && (
        <div className="grid gap-3">
          <h3 className="font-medium">Google</h3>
          <p className="text-sm">{t(google.linked ? 'methods.isLinked' : 'methods.notLinked')}</p>
          {google.linked ? (
            <UnlinkGoogle
              only={!password}
              onUnlinked={() => {
                finish('googleUnlinked')
              }}
            />
          ) : (
            <Button asChild variant="outline" className="w-fit">
              <a
                href={`/api/session/google?${new URLSearchParams([
                  ['locale', locale],
                  ['link', 'true']
                ]).toString()}`}
              >
                <GoogleMark />
                {t('methods.linkGoogle')}
              </a>
            </Button>
          )}
        </div>
      )}
    </SettingsCard>
  )
}
