'use client'

import { ERASURE_DELAY_DAYS, requestDeletionSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { TextField } from '@/components/account/text-field'
import { ExportLink } from '@/components/data/export-link'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { NOTICE } from '@/lib/session/notice'
import { SettingsCard } from './settings-card'
import { PendingLabel } from '@/components/account/pending-label'

/** What deleting the account does, the export again, the password when the account has one, and the button that asks for it. */
function DeletionForm({ password, onCancel }: { password: boolean; onCancel: () => void }): JSX.Element {
  const t = useTranslations('Settings.data')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: requestDeletionSchema,
    send: (body) => api.POST('/account/deletion', { body }),
    onSuccess: () => {
      // The API ended every session: the sign-in page follows, and says what happened
      router.replace(`/sign-in?notice=${NOTICE.DeletionScheduled}`)
      router.refresh()
    }
  })
  // An account with a password must give it; the empty field is not a password the contract takes
  const toBody = (element: HTMLFormElement): unknown => (password ? valuesOf(element) : {})

  return (
    <form
      noValidate
      onSubmit={form.submit(toBody)}
      aria-labelledby="delete-account-title"
      className="grid gap-4 rounded-md border border-destructive/50 p-4"
    >
      <h3 id="delete-account-title" className="font-semibold">
        {t('confirm.title')}
      </h3>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        <li>{t('confirm.bots')}</li>
        <li>{t('confirm.posts')}</li>
        <li>{t('confirm.telegram')}</li>
        <li>{t('confirm.erase', { days: ERASURE_DELAY_DAYS })}</li>
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <ExportLink label={t('export')} />
        <p className="text-sm text-muted-foreground">{t('confirm.exportFirst')}</p>
      </div>
      {password ? (
        <TextField
          name="password"
          type="password"
          autoComplete="current-password"
          label={t('confirm.passwordLabel')}
          hint={t('confirm.passwordHint')}
          error={form.invalid.includes('password') ? fields('password.error') : undefined}
        />
      ) : (
        <p className="text-sm">{t('confirm.noPassword')}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="destructive" disabled={form.pending}>
          <PendingLabel pending={form.pending} label={t('confirm.submit')} pendingLabel={t('confirm.pending')} />
        </Button>
        <Button type="button" variant="outline" disabled={form.pending} onClick={onCancel}>
          {t('confirm.cancel')}
        </Button>
      </div>
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** "Your data": the export of everything the service keeps, and the deletion of the account, which a first button only opens (task 12.18). */
export function DataCard({ password }: { password: boolean }): JSX.Element {
  const t = useTranslations('Settings.data')
  const [confirming, setConfirming] = useState(false)

  return (
    <SettingsCard id="your-data" title={t('title')} lead={t('lead')}>
      <div className="flex flex-wrap items-center gap-3">
        <ExportLink label={t('export')} />
        <p className="text-sm text-muted-foreground">{t('exportHint')}</p>
      </div>
      {confirming ? (
        <DeletionForm
          password={password}
          onCancel={() => {
            setConfirming(false)
          }}
        />
      ) : (
        <div>
          <Button
            variant="outline"
            aria-expanded={false}
            onClick={() => {
              setConfirming(true)
            }}
          >
            {t('delete')}
          </Button>
        </div>
      )}
    </SettingsCard>
  )
}
