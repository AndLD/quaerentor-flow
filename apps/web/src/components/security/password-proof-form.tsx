import { passwordProofSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { valuesOf } from '@/lib/forms/field-values'
import { type ApiOutcome, useApiForm } from '@/lib/forms/use-api-form'

/** A change that asks for the account's password first, and one button that makes it. */
export function PasswordProofForm<Outcome extends ApiOutcome>({
  label,
  send,
  onSuccess
}: {
  label: string
  send: (body: { password: string }) => Promise<Outcome>
  onSuccess: (answer: NonNullable<Outcome['data']>) => void
}): JSX.Element {
  const t = useTranslations('Security')
  const fields = useTranslations('Fields')
  const form = useApiForm({
    schema: passwordProofSchema,
    send,
    onSuccess: (_body, answer) => {
      onSuccess(answer)
    }
  })
  return (
    <form noValidate onSubmit={form.submit(valuesOf)} className="grid gap-4">
      <TextField
        name="password"
        type="password"
        autoComplete="current-password"
        label={t('yourPassword')}
        error={form.invalid.includes('password') ? fields('password.error') : undefined}
      />
      <SubmitButton pending={form.pending} label={label} pendingLabel={t('working')} />
      <FormFailure failure={form.failure} />
    </form>
  )
}
