'use client'

import { MIN_MINUTES_BETWEEN_RUNS, scheduleSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The schedule a new bot starts with: the times of day, each added and removed on its own, saved all at once (task 13.14). */
export function ScheduleDefaultForm({ times }: { times: readonly string[] }): JSX.Element {
  const t = useTranslations('AdminDefaults.schedule')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<readonly string[]>(times)
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: scheduleSchema,
    send: (body) => api.PUT('/admin/defaults/schedule', { body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })
  const change = (next: readonly string[]): void => {
    setSaved(false)
    setDraft(next)
  }
  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run({ times: [...draft].sort() })
      }}
    >
      <h3 className="text-base font-semibold">{t('title')}</h3>
      <p className="text-muted-foreground">{t('lead', { hours: MIN_MINUTES_BETWEEN_RUNS / 60 })}</p>
      {draft.map((time, index) => (
        <div key={index} className="flex items-end gap-2">
          <div className="grow">
            <TextField
              name={`time-${String(index)}`}
              type="time"
              label={t('time', { number: index + 1 })}
              value={time}
              onChange={(event) => {
                change(draft.map((other, at) => (at === index ? event.target.value : other)))
              }}
            />
          </div>
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              change(draft.filter((_time, at) => at !== index))
            }}
          >
            {t('removeTime', { number: index + 1 })}
          </Button>
        </div>
      ))}
      {form.invalid.includes('times') && (
        <p role="alert" className="text-sm text-destructive">
          {t('invalid', { hours: MIN_MINUTES_BETWEEN_RUNS / 60 })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          type="button"
          onClick={() => {
            change([...draft, ''])
          }}
        >
          {t('addTime')}
        </Button>
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
