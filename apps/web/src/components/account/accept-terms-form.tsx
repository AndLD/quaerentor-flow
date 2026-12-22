'use client'

import { acceptLegalSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { AREA_PATH } from '@/lib/session/areas'
import { useApiForm } from '@/lib/forms/use-api-form'
import { AccountCard } from './account-card'
import { FormFailure } from './form-failure'
import { SubmitButton } from './submit-button'
import { TermsLabel } from './terms-label'

/**
 * Where a signed-in user accepts the versions in force of the terms of use and of the privacy policy (task 14.5): after signing up with Google,
 * and when a new version takes effect. They go on to the page they came for.
 */
export function AcceptTermsForm({ next }: { next: string | null }): JSX.Element {
  const t = useTranslations('AcceptTerms')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const termsId = useId()
  const [api] = useState(() => createApiClient())
  const [acceptsTerms, setAcceptsTerms] = useState(false)

  const form = useApiForm({
    schema: acceptLegalSchema,
    send: (body) => api.POST('/account/legal', { body }),
    onSuccess: () => {
      router.replace(next ?? AREA_PATH.Cabinet)
    }
  })

  return (
    <AccountCard title={t('title')} lead={t('lead')} footer={null}>
      <form noValidate onSubmit={form.submit(() => ({ acceptsTerms }))} className="grid gap-4">
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id={termsId}
              checked={acceptsTerms}
              onCheckedChange={(checked) => {
                setAcceptsTerms(checked === true)
              }}
              aria-invalid={form.invalid.includes('acceptsTerms') ? true : undefined}
              aria-describedby={form.invalid.includes('acceptsTerms') ? `${termsId}-error` : undefined}
            />
            <Label htmlFor={termsId}>
              <TermsLabel />
            </Label>
          </div>
          {form.invalid.includes('acceptsTerms') && (
            <p id={`${termsId}-error`} className="text-sm text-destructive">
              {fields('terms.error')}
            </p>
          )}
        </div>
        <FormFailure failure={form.failure} />
        <SubmitButton wide pending={form.pending} label={t('submit')} pendingLabel={t('pending')} />
      </form>
    </AccountCard>
  )
}
