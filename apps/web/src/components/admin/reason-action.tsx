'use client'

import { type JSX, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextAreaField } from '@/components/account/text-area-field'
import { Button } from '@/components/ui/button'
import type { Failure } from '@/lib/forms/failure'

/**
 * An action of the admin area that needs a reason, which the person it touches reads (a bot blocked, a right taken): the first press opens a
 * field for the reason, the second does it. The words are the page's.
 */
export function ReasonAction({
  name,
  label,
  question,
  fieldLabel,
  hint,
  confirmLabel,
  longest,
  pending,
  failure,
  onConfirm
}: {
  /** The name of the field, unique on the page. */
  name: string
  label: string
  question: string
  fieldLabel: string
  hint: string
  confirmLabel: string
  longest: number
  pending: boolean
  failure: Failure | null
  onConfirm: (reason: string) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  if (!asking) {
    return (
      <Button
        variant="outline"
        className="h-auto min-h-9 w-fit max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
        onClick={() => {
          setAsking(true)
        }}
      >
        {label}
      </Button>
    )
  }
  return (
    <div className="grid gap-2">
      <p className="text-sm [overflow-wrap:anywhere]">{question}</p>
      <TextAreaField
        name={name}
        label={fieldLabel}
        hint={hint}
        maxLength={longest}
        rows={3}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value)
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
          disabled={pending || reason.trim() === ''}
          onClick={() => {
            onConfirm(reason)
          }}
        >
          <PendingLabel pending={pending} label={confirmLabel} pendingLabel={t('working')} />
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            setAsking(false)
          }}
        >
          {t('cancel')}
        </Button>
      </div>
      <FormFailure failure={failure} />
    </div>
  )
}
