'use client'

import { giveUserPlanSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * The plan of a user, given by hand (task 17.10): the custom plan of a customer who wrote through "Contact sales", or a paid plan for nothing. The limits
 * raised for the user stay as they are and are set in the card of their limits. An admin with `plans.manage` changes it; the plan itself is on the page's head.
 */
export function UserPlanCard({
  userId,
  plan,
  plans,
  onGiven
}: {
  userId: string
  plan: string
  /** The plans of the catalog, hidden ones too. */
  plans: readonly { readonly id: string; readonly name: string }[]
  onGiven: (plan: string) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.givePlan')
  const [api] = useState(() => createApiClient())
  const [chosen, setChosen] = useState(plan)
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: giveUserPlanSchema,
    send: (body) => api.PUT('/admin/users/{userId}/plan', { params: { path: { userId } }, body }),
    onSuccess: (_body, answer) => {
      setSaved(true)
      onGiven(answer.plan)
    }
  })
  // A plan the catalog lacks (an old record) is still named, so that the choice shows what the user has
  const options = plans.some(({ id }) => id === plan) ? plans : [...plans, { id: plan, name: plan }]
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <form
        noValidate
        aria-label={t('form')}
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          setSaved(false)
          void form.run({ plan: chosen })
        }}
      >
        <SelectField
          name="plan"
          label={t('plan')}
          value={chosen}
          onChange={(event) => {
            setSaved(false)
            setChosen(event.target.value)
          }}
        >
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <p className="text-sm text-muted-foreground">{t('note')}</p>
        <SubmitButton pending={form.pending} label={t('give')} pendingLabel={t('giving')} />
        {saved && <p role="status">{t('given')}</p>}
        <FormFailure failure={form.failure} />
      </form>
    </SettingsCard>
  )
}
