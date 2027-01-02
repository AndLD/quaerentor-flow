'use client'

import { type JSX, type ReactNode, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import type { Failure } from '@/lib/forms/failure'

/**
 * An action of the admin area that asks to be confirmed: the first press shows what it will do, the second does it. The words of the
 * buttons and of the question are the page's.
 */
export function ConfirmedAction({
  label,
  question,
  confirmLabel,
  pending,
  failure,
  destructive = false,
  disabled = false,
  done,
  onConfirm
}: {
  label: string
  question: string
  confirmLabel: string
  pending: boolean
  failure: Failure | null
  destructive?: boolean
  /** The action cannot be confirmed yet, for a reason that the page shows beside it. */
  disabled?: boolean
  /** What shows when the action was done, in place of the first button. */
  done?: ReactNode
  onConfirm: () => void
}): JSX.Element {
  const t = useTranslations('AdminUsers')
  const [asking, setAsking] = useState(false)
  if (done !== undefined) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {done}
      </p>
    )
  }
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
      <p className="text-sm">{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={destructive ? 'destructive' : 'default'}
          className="h-auto min-h-9 max-w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]"
          disabled={pending || disabled}
          onClick={onConfirm}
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
