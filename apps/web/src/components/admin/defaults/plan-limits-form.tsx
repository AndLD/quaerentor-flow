'use client'

import {
  GUESTS_PER_BOT,
  type Limits,
  MOST_PLAN_LIMIT,
  type PlanLimits,
  planLimitsSchema,
  SENTENCE_LENGTH,
  UNLIMITED
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** The limits that are a number between bounds, with no unlimited (I-227, task 22.5). */
const BOUNDS: Readonly<Partial<Record<keyof PlanLimits, { readonly min: number; readonly max: number }>>> = {
  sentenceLength: SENTENCE_LENGTH,
  guestsPerBot: GUESTS_PER_BOT
}

const FIELDS = Object.keys(planLimitsSchema.shape) as (keyof PlanLimits)[]

type Draft = Readonly<Record<keyof PlanLimits, string>>

const draftOf = (limits: Limits): Draft =>
  Object.fromEntries(FIELDS.map((field) => [field, limits[field] === UNLIMITED ? '' : String(limits[field])])) as Draft

/** A field left empty is no number, so that it is refused and not taken as zero. */
const numbersOf = (draft: Draft): unknown =>
  Object.fromEntries(FIELDS.map((field) => [field, draft[field].trim() === '' ? Number.NaN : Number(draft[field])]))

/** Where the limits of a plan are saved from: the page Defaults (`defaults.manage`) or the page Plans (`plans.manage`, task 17.2); the store is the same. */
export type LimitsPage = 'defaults' | 'plans'

/** The limits of one plan, all saved at once; they hold for the next use of them (task 13.14). */
export function PlanLimitsForm({
  id,
  name,
  limits,
  page = 'defaults'
}: {
  id: string
  name: string
  limits: Limits
  page?: LimitsPage
}): JSX.Element {
  const t = useTranslations('AdminDefaults.plans')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [draft, setDraft] = useState<Draft>(() => draftOf(limits))
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: planLimitsSchema,
    send: (body) =>
      page === 'plans'
        ? api.PUT('/admin/plans/{planId}/limits', { params: { path: { planId: id } }, body })
        : api.PUT('/admin/defaults/plans/{planId}', { params: { path: { planId: id } }, body }),
    onSuccess: () => {
      setSaved(true)
      router.refresh()
    }
  })
  return (
    <form
      noValidate
      aria-label={t('plan', { name })}
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run(numbersOf(draft))
      }}
    >
      <h4 className="font-semibold">{t('plan', { name })}</h4>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => (
          <TextField
            key={field}
            name={`${id}-${field}`}
            label={t(`fields.${field}`)}
            inputMode="numeric"
            value={draft[field]}
            error={
              form.invalid.includes(field)
                ? BOUNDS[field] !== undefined
                  ? t('boundedError', BOUNDS[field])
                  : t('fieldError', { max: MOST_PLAN_LIMIT })
                : undefined
            }
            onChange={(event) => {
              const value = event.target.value
              setSaved(false)
              setDraft((current) => ({ ...current, [field]: value }))
            }}
          />
        ))}
      </div>
      <SubmitButton pending={form.pending} label={t('save', { name })} pendingLabel={t('working')} />
      {saved && <p role="status">{t('saved', { name })}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
