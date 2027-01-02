'use client'

import { type IncidentCleanup, incidentCleanupSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The clean-up of the closed incidents (task 18.4): on or off, and after how many days of their end; an admin who may change it sees the form, the others the setting. */
export function SupportCleanupCard({
  initial,
  canManage
}: {
  initial: IncidentCleanup
  canManage: boolean
}): JSX.Element {
  const t = useTranslations('AdminSupport')
  const [api] = useState(() => createApiClient())
  const [cleanup, setCleanup] = useState(initial)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [days, setDays] = useState(String(initial.days))
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: incidentCleanupSchema,
    send: (body) => api.PUT('/admin/support/cleanup', { body }),
    onSuccess: (_body, answer) => {
      setCleanup(answer)
      setSaved(true)
    }
  })
  return (
    <SettingsCard id="cleanup" title={t('cleanup.title')} lead={t('cleanup.lead')}>
      {canManage ? (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setSaved(false)
            void form.run({ enabled, days: days.trim() === '' ? Number.NaN : Number(days) })
          }}
        >
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              role="switch"
              className="size-5 accent-primary"
              checked={enabled}
              disabled={form.pending}
              onChange={(event) => {
                setEnabled(event.target.checked)
                setSaved(false)
              }}
            />
            {t('cleanup.on')}
          </label>
          <TextField
            name="days"
            type="number"
            inputMode="numeric"
            min={1}
            max={3650}
            label={t('cleanup.days')}
            error={form.invalid.includes('days') ? t('cleanup.daysError') : undefined}
            value={days}
            onChange={(event) => {
              setDays(event.target.value)
              setSaved(false)
            }}
          />
          <SubmitButton pending={form.pending} label={t('cleanup.save')} pendingLabel={t('cleanup.saving')} />
          {saved && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('cleanup.saved')}
            </p>
          )}
          <FormFailure failure={form.failure} />
        </form>
      ) : null}
      <p data-testid="cleanup-state" role="status" className="text-sm text-muted-foreground">
        {cleanup.enabled ? t('cleanup.stateOn', { days: cleanup.days }) : t('cleanup.stateOff')}
      </p>
    </SettingsCard>
  )
}
