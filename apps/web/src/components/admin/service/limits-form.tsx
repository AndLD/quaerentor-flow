'use client'

import { type TestLimits, testLimitsSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const FIELDS = Object.keys(testLimitsSchema.shape) as (keyof TestLimits)[]

type Draft = Readonly<Record<keyof TestLimits, string>>

const draftOf = (limits: TestLimits): Draft =>
  Object.fromEntries(FIELDS.map((field) => [field, String(limits[field])])) as Draft

/** A field left empty is no number, so that it is refused and not taken as zero. */
const numbersOf = (draft: Draft): unknown =>
  Object.fromEntries(FIELDS.map((field) => [field, draft[field].trim() === '' ? Number.NaN : Number(draft[field])]))

/** The limits of the test mode, all saved at once; they apply to the next run and request (task 21.7). */
export function LimitsForm({ limits }: { limits: TestLimits }): JSX.Element {
  const t = useTranslations('AdminDashboard.service.limits')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<Draft>(() => draftOf(limits))
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: testLimitsSchema,
    send: (body) => api.PUT('/admin/service/test-limits', { body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })
  return (
    <form
      noValidate
      aria-label={t('title')}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run(numbersOf(draft))
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <TextField
            key={field}
            name={field}
            label={t(`fields.${field}`)}
            inputMode="numeric"
            value={draft[field]}
            error={form.invalid.includes(field) ? t('fieldError') : undefined}
            onChange={(event) => {
              const value = event.target.value
              setSaved(false)
              setDraft((current) => ({ ...current, [field]: value }))
            }}
          />
        ))}
      </div>
      <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
