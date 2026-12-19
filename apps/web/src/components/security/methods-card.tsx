'use client'

import { type AccountSecurity, addPasswordSchema, API_ERROR_CODE } from '@quaerentor/contracts'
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
import { PendingLabel } from '@/components/account/pending-label'

/** The way to Google and back to this page, to link it or to confirm that the person is its owner. */
function GoogleLink({ purpose, label }: { purpose: 'link' | 'confirm'; label: string }): JSX.Element {
  const locale = useLocale()
  return (
    <Button asChild variant="outline" className="w-fit">
      <a
        href={`/api/session/google?${new URLSearchParams([
          ['locale', locale],
          [purpose, 'true']
        ]).toString()}`}
      >
        <GoogleMark />
        {label}
      </a>
    </Button>
  )
}

/**
 * The first password of an account made with Google. The API takes it only after a new sign-in with Google in this session (I-46): without
 * one the page asks for that first.
 */
function AddPassword({
  allowed,
  onAdded,
  onExpired
}: {
  allowed: boolean
  onAdded: () => void
  onExpired: () => void
}): JSX.Element {
  const t = useTranslations('Security')
  const fields = useTranslations('Fields')
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: addPasswordSchema,
    send: (body) => api.POST('/account/sign-in-methods/password', { body }),
    onSuccess: onAdded,
    onRefused: (failure) => {
      // The confirmation has grown old: the card asks for a new one, under what the API said
      if (failure === API_ERROR_CODE.GoogleConfirmationNeeded) onExpired()
      return false
    }
  })
  if (!allowed) {
    return (
      <>
        <p className="text-sm">{t('methods.noPassword')}</p>
        <p className="text-sm">{t('methods.confirmFirst')}</p>
        <GoogleLink purpose="confirm" label={t('methods.confirmGoogle')} />
        <FormFailure failure={form.failure} />
      </>
    )
  }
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
        <PendingLabel pending={form.pending} label={t('methods.unlinkGoogle')} pendingLabel={t('working')} />
      </Button>
      <p className="text-sm text-muted-foreground">{t(only ? 'methods.onlyGoogle' : 'methods.unlinkHint')}</p>
      <FormFailure failure={form.failure} />
    </>
  )
}

/** What the card tells of a coming back from Google, and whether it is good news. */
const NOTICE_TEXT = {
  [LINK_NOTICE.Linked]: { good: true, text: 'methods.googleLinked' },
  [LINK_NOTICE.Confirmed]: { good: true, text: 'methods.googleConfirmed' },
  [LINK_NOTICE.OtherAccount]: { good: false, text: 'methods.otherAccount' },
  [LINK_NOTICE.Failed]: { good: false, text: 'methods.linkFailed' },
  [LINK_NOTICE.NotConfirmed]: { good: false, text: 'methods.notConfirmed' },
  [LINK_NOTICE.ConfirmFailed]: { good: false, text: 'methods.confirmFailed' }
} as const satisfies Readonly<Record<LinkNotice, { readonly good: boolean; readonly text: string }>>

/** The ways into the account (task 12.17): the password, and Google linked or not, with what came of a linking or a confirmation. */
export function MethodsCard({
  password,
  passwordAllowed,
  google,
  notice
}: Pick<AccountSecurity, 'password' | 'passwordAllowed' | 'google'> & { notice: LinkNotice | null }): JSX.Element {
  const t = useTranslations('Security')
  const router = useRouter()
  const [done, setDone] = useState<'passwordAdded' | 'googleUnlinked' | null>(null)

  const finish = (what: 'passwordAdded' | 'googleUnlinked'): void => {
    setDone(what)
    router.refresh()
  }
  // A confirmation is told while it holds: the address keeps its word longer
  const past = notice === LINK_NOTICE.Confirmed && !passwordAllowed
  const told = done === null && notice !== null && !past ? NOTICE_TEXT[notice] : null

  return (
    <SettingsCard title={t('methods.title')} lead={t('methods.lead')}>
      <FormStatus text={told?.good === true ? t(told.text) : done === null ? null : t(`methods.${done}`)} />
      {told?.good === false && (
        <p role="alert" className="text-sm text-destructive">
          {t(told.text)}
        </p>
      )}
      <div className="grid gap-3">
        <h3 className="font-medium">{t('methods.password')}</h3>
        {password ? (
          <p className="text-sm">{t('methods.hasPassword')}</p>
        ) : (
          <AddPassword
            allowed={passwordAllowed}
            onAdded={() => {
              finish('passwordAdded')
            }}
            onExpired={() => {
              router.refresh()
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
            <GoogleLink purpose="link" label={t('methods.linkGoogle')} />
          )}
        </div>
      )}
    </SettingsCard>
  )
}
