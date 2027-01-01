'use client'

import { type AdminTrial, setTrialSchema, TRIAL_DAYS } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/**
 * The length of the trial of Pro (task 17.4), in days: a week until an admin sets it. It holds for the trials that begin after the setting, and one
 * that runs keeps its end.
 */
export function TrialPanel({ initial, timeZone }: { initial: AdminTrial; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBuying.trial')
  const { time } = useZonedTime(timeZone)
  const field = useId()
  const [saved, setSaved] = useState(initial)
  const [days, setDays] = useState(String(initial.days))
  const api = createApiClient()
  const form = useApiForm({
    schema: setTrialSchema,
    send: (body) => api.PUT('/admin/billing/trial', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead', { min: TRIAL_DAYS.min, max: TRIAL_DAYS.max })}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run({ days: days.trim() === '' ? Number.NaN : Number(days) })
        }}
      >
        <div className="grid gap-1">
          <label htmlFor={field} className="text-sm font-medium">
            {t('days')}
          </label>
          <input
            id={field}
            type="number"
            inputMode="numeric"
            min={TRIAL_DAYS.min}
            max={TRIAL_DAYS.max}
            value={days}
            onChange={(event) => {
              setDays(event.target.value)
            }}
            aria-invalid={form.invalid.includes('days')}
            className="h-9 w-28 rounded-md border bg-background px-2 text-sm"
          />
          {form.invalid.includes('days') && (
            <p role="alert" className="text-sm text-destructive">
              {t('daysError', { min: TRIAL_DAYS.min, max: TRIAL_DAYS.max })}
            </p>
          )}
        </div>
        <p data-testid="trial-changed" className="text-xs text-muted-foreground wrap-anywhere">
          {saved.changedAt === null
            ? t('neverChanged', { days: saved.days })
            : t('changed', {
                days: saved.days,
                who: saved.changedBy?.email ?? t('someone'),
                when: time(saved.changedAt)
              })}
        </p>
        <FormFailure failure={form.failure} />
        <div>
          <Button type="submit" disabled={form.pending}>
            <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
          </Button>
        </div>
      </form>
    </SettingsCard>
  )
}
