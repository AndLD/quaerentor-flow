'use client'

import { READER_CLEANUP_DAYS, readerCleanupSchema, type ReaderCleanup } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { CheckField } from '@/components/account/check-field'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The text of the days field as the contract has it: digits are a number, anything else is left for the schema to refuse. */
const daysOf = (text: string): number | string => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : text.trim())

/**
 * The clean-up of the records of the stopped and the removed (task 27.3): off until an admin turns it on, and its days. The page says, before it is
 * turned on, that an old link then lets a person in again, and asks once more at the press that turns it on.
 */
export function ReaderCleanupCard({ cleanup, canManage }: { cleanup: ReaderCleanup; canManage: boolean }): JSX.Element {
  const t = useTranslations('AdminReaders')
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(cleanup)
  const [enabled, setEnabled] = useState(cleanup.enabled)
  const [days, setDays] = useState(String(cleanup.days))
  const [asking, setAsking] = useState(false)
  const [done, setDone] = useState(false)
  const form = useApiForm({
    schema: readerCleanupSchema,
    send: (body) => api.PUT('/admin/readers/settings', { body }),
    onSuccess: (_body, answer) => {
      setSaved(answer.cleanup)
      setAsking(false)
      setDone(true)
    }
  })
  const turningOn = enabled && !saved.enabled
  return (
    <SettingsCard title={t('cleanupTitle')} lead={t('cleanupLead')}>
      <p className="text-sm text-muted-foreground" data-testid="cleanup-state">
        {saved.enabled ? t('cleanupIsOn', { days: saved.days }) : t('cleanupIsOff')}
      </p>
      <p role="note" className="rounded-md border border-warning-text/40 p-2 text-sm">
        {t('cleanupWarning')}
      </p>
      {canManage && (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setDone(false)
            if (turningOn && !asking) {
              setAsking(true)
              return
            }
            void form.run({ enabled, days: daysOf(days) })
          }}
        >
          <CheckField
            label={t('cleanupOn')}
            checked={enabled}
            onChange={(checked) => {
              setEnabled(checked)
              setAsking(false)
              setDone(false)
            }}
          />
          <TextField
            name="days"
            inputMode="numeric"
            label={t('cleanupDays')}
            hint={t('cleanupDaysHint', { fewest: READER_CLEANUP_DAYS.Fewest, most: READER_CLEANUP_DAYS.Most })}
            value={days}
            error={
              form.invalid.includes('days')
                ? t('cleanupDaysHint', { fewest: READER_CLEANUP_DAYS.Fewest, most: READER_CLEANUP_DAYS.Most })
                : undefined
            }
            onChange={(event) => {
              setDays(event.target.value)
              setAsking(false)
              setDone(false)
            }}
          />
          {asking && (
            <p role="alert" className="text-sm">
              {t('cleanupConfirmQuestion', { days: Number(daysOf(days)) || READER_CLEANUP_DAYS.Default })}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={form.pending}>
              <PendingLabel
                pending={form.pending}
                label={asking ? t('cleanupConfirm') : t('cleanupSave')}
                pendingLabel={t('working')}
              />
            </Button>
            {asking && (
              <Button
                type="button"
                variant="outline"
                disabled={form.pending}
                onClick={() => {
                  setAsking(false)
                }}
              >
                {t('cancel')}
              </Button>
            )}
            {done && (
              <span role="status" className="text-sm text-success-text">
                {t('cleanupSaved')}
              </span>
            )}
          </div>
          <FormFailure failure={form.failure} />
        </form>
      )}
    </SettingsCard>
  )
}
