'use client'

import { type CheckedPromoCode, type PlanPeriod } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useId, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { formatUsd } from '@/lib/plans/money'

/** The lowest amount of a payment the gateway takes, in cents: what the page says when a discount was cut there. */
const LOWEST_PAYMENT_CENTS = 100

/** A code that the service checked for this plan and period, with the text the buyer typed, which the checkout sends. */
export interface AppliedPromo {
  readonly code: string
  readonly checked: CheckedPromoCode
}

/**
 * The field of a promo code on the checkout (task 17.5): the buyer types it on the service's own page, since the gateway's page cannot take the
 * service's codes; the service checks its rules and this user's use of it, and tells the price that follows before anything is paid. A code that is
 * applied is sent with the checkout, which checks it again and holds one of its uses for it.
 */
export function PromoCodeField({
  planId,
  period,
  applied,
  onApplied
}: {
  planId: string
  period: PlanPeriod
  applied: AppliedPromo | null
  onApplied: (applied: AppliedPromo | null) => void
}): JSX.Element {
  const t = useTranslations('Checkout')
  const id = useId()
  const api = createApiClient()
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  // The period the buyer has now: an answer for another one came late, and says nothing of this checkout
  const shown = useRef(period)
  useEffect(() => {
    shown.current = period
  }, [period])

  async function apply(): Promise<void> {
    const code = text.trim()
    if (code === '') return
    setFailure(null)
    setPending(true)
    try {
      const { data, error } = await api.POST('/billing/promo-code', { body: { planId, period, code } })
      if (shown.current !== period) return
      if (data === undefined) setFailure(failureOf(error))
      else onApplied({ code, checked: data })
    } catch {
      setFailure(NETWORK_FAILURE)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="grid gap-2" data-testid="promo-field">
      <label htmlFor={id} className="font-medium">
        {t('promoTitle')}
      </label>
      {applied === null ? (
        <>
          <p className="text-sm text-muted-foreground">{t('promoHint')}</p>
          <div className="flex gap-2">
            <Input
              id={id}
              value={text}
              autoComplete="off"
              autoCapitalize="characters"
              aria-label={t('promoLabel')}
              onChange={(event) => {
                setText(event.target.value)
              }}
              onKeyDown={(event) => {
                // Enter applies the code, and never sends the checkout
                if (event.key !== 'Enter') return
                event.preventDefault()
                void apply()
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={pending || text.trim() === ''}
              onClick={() => void apply()}
            >
              {pending ? t('promoApplying') : t('promoApply')}
            </Button>
          </div>
          <FormFailure failure={failure} />
        </>
      ) : (
        <div className="grid gap-1 rounded-lg border p-3" role="status" data-testid="promo-applied">
          <p className="font-mono text-sm font-semibold wrap-anywhere">{applied.code.toUpperCase()}</p>
          <p className="text-sm" data-testid="promo-price">
            {discountText(t, applied.checked)}
          </p>
          {applied.checked.price.cut && (
            <p className="text-sm text-muted-foreground">
              {t('promoCut', { lowest: formatUsd(LOWEST_PAYMENT_CENTS) })}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onApplied(null)
                setText('')
              }}
            >
              {t('promoRemove')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** What the code does to the price, in the page's words: the first payment, a number of payments, or every one, and what comes after. */
function discountText(t: ReturnType<typeof useTranslations<'Checkout'>>, { price }: CheckedPromoCode): string {
  const values = { pay: formatUsd(price.payCents), price: formatUsd(price.priceCents) }
  if (price.payments === null) return t('promoForever', values)
  if (price.payments === 1) return `${t('promoFirst', values)} ${t('promoThen', values)}`
  return `${t('promoPayments', { ...values, count: price.payments })} ${t('promoThen', values)}`
}
