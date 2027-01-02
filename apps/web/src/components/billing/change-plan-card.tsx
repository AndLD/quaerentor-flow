'use client'

import { changeSubscriptionSchema, type PlanPeriod } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { type BillingStoreOfCard, type PlanChoice, choiceKey } from '@/lib/billing/change-terms'
import { type ApiOutcome, useApiForm } from '@/lib/forms/use-api-form'
import { formatUsd } from '@/lib/plans/money'

/** What the subscription is and what it waits for, as the card needs it: the words are made on the page, in the person's time zone. */
export interface ChangePlanProps {
  readonly choices: readonly PlanChoice[]
  /** The name of each plan by its id. */
  readonly names: Readonly<Record<string, string>>
  /** The plan and the period held. */
  readonly held: { readonly planId: string; readonly period: PlanPeriod }
  /** The day the paid period ends, in the person's time zone; nothing when the gateway did not tell it. */
  readonly when: string | null
  /** The plan that waits for that day, if one does: it may be taken back. */
  readonly waiting: { readonly planId: string; readonly period: PlanPeriod; amountCents: number } | null
  /** The store of the subscription: the user's own, or the admin's test one on the page of test payments (task 17.15). */
  readonly store?: BillingStoreOfCard
}

/**
 * The change of the plan (task 17.7). Before the press the card says what is charged now and what from the next period, for the plan that is chosen:
 * a bigger one begins at once and the gateway charges the difference for the days left of the paid period (never more than the new price), a smaller
 * one charges nothing now and begins when the paid period ends, and until then it may be taken back.
 */
export function ChangePlanCard({ choices, names, held, when, waiting, store = 'live' }: ChangePlanProps): JSX.Element {
  const t = useTranslations('Billing.change')
  const router = useRouter()
  const group = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: changeSubscriptionSchema,
    // Either answer only makes the page read itself again
    send: (body): Promise<ApiOutcome> =>
      store === 'test'
        ? api.PUT('/admin/billing/test/subscription', { body })
        : api.PUT('/billing/subscription', { body }),
    onSuccess: () => {
      setPicked(null)
      router.refresh()
    }
  })
  const chosen = choices.find((choice) => choiceKey(choice) === picked) ?? null
  const name = (planId: string): string => names[planId] ?? planId
  const day = { known: when === null ? 'no' : 'yes', when: when ?? '' }
  return (
    <SettingsCard id="change" title={t('title')} lead={t('lead')}>
      {waiting !== null && (
        <div data-testid="waiting-change" className="grid gap-3 rounded-lg border p-4 text-sm">
          <p>
            {t('waiting', {
              plan: name(waiting.planId),
              period: waiting.period,
              price: formatUsd(waiting.amountCents),
              ...day
            })}
          </p>
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={form.pending}
              onClick={() => {
                void form.run(held)
              }}
            >
              <PendingLabel pending={form.pending} label={t('takeBack')} pendingLabel={t('working')} />
            </Button>
          </div>
        </div>
      )}
      {choices.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (chosen !== null) void form.run({ planId: chosen.planId, period: chosen.period })
          }}
        >
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-medium">{t('choose')}</legend>
            {choices.map((choice) => (
              <label key={choiceKey(choice)} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={group}
                  value={choiceKey(choice)}
                  checked={picked === choiceKey(choice)}
                  onChange={() => {
                    setPicked(choiceKey(choice))
                  }}
                  className="size-4 accent-primary"
                />
                {t('option', {
                  plan: name(choice.planId),
                  period: choice.period,
                  price: formatUsd(choice.amountCents)
                })}
              </label>
            ))}
          </fieldset>
          {chosen !== null && (
            <p role="status" data-testid="change-terms" className="rounded-lg border p-3 text-sm">
              {chosen.bigger
                ? t('biggerTerms', {
                    price: formatUsd(chosen.amountCents),
                    period: chosen.period,
                    ...day
                  })
                : t('smallerTerms', {
                    current: name(held.planId),
                    price: formatUsd(chosen.amountCents),
                    period: chosen.period,
                    ...day
                  })}
            </p>
          )}
          <FormFailure failure={form.failure} />
          <div>
            <Button type="submit" disabled={form.pending || chosen === null}>
              <PendingLabel pending={form.pending} label={t('submit')} pendingLabel={t('working')} />
            </Button>
          </div>
        </form>
      )}
    </SettingsCard>
  )
}
