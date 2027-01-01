'use client'

import { PAYMENT_MODE, type PaymentMode } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'

const MODES = [PAYMENT_MODE.Live, PAYMENT_MODE.Test] as const

/** The mode of the list, live or test, each said in words, and under the buttons a note that says which it is, in a colour for a test one. */
export function BillingMode({
  mode,
  pending,
  onPick
}: {
  mode: PaymentMode
  pending: boolean
  onPick: (mode: PaymentMode) => void
}): JSX.Element {
  const t = useTranslations('AdminBilling')
  return (
    <div className="grid gap-3">
      <div role="group" aria-label={t('modeLabel')} className="flex flex-wrap gap-2">
        {MODES.map((each) => (
          <Button
            key={each}
            variant={mode === each ? 'default' : 'outline'}
            aria-pressed={mode === each}
            disabled={pending}
            onClick={() => {
              onPick(each)
            }}
          >
            {t(`modes.${each}`)}
          </Button>
        ))}
      </div>
      <p
        data-testid="billing-mode-note"
        role="status"
        className={
          mode === PAYMENT_MODE.Test
            ? 'rounded-md border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950'
            : 'text-sm text-muted-foreground'
        }
      >
        {t(`modeNote.${mode}`)}
      </p>
    </div>
  )
}
