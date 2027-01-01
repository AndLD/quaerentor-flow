'use client'

import {
  type AdminTestPayments,
  type Checkout,
  type LimitName,
  SUBSCRIPTION_STATE,
  TEST_CARDS,
  TEST_EVENT,
  type TestEventKind,
  type TestOfferItem
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { formatUsd } from '@/lib/plans/money'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** How the browser goes to the test store's page: a seam for the tests. */
export const browser = {
  goTo: (url: string): void => {
    window.location.assign(url)
  }
}

/** What a press on the page asks of the API. */
type Action =
  | { readonly kind: 'read' }
  | { readonly kind: 'checkout'; readonly offer: TestOfferItem }
  | { readonly kind: 'change'; readonly planId: string; readonly period: TestOfferItem['period'] }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'end' }
  | { readonly kind: 'event'; readonly event: TestEventKind }
  | { readonly kind: 'trial' }

const ACTION = z.custom<Action>((value) => typeof value === 'object' && value !== null && 'kind' in value)

/** The events a test card cannot bring, in the order the page offers them. */
const EVENTS = [
  TEST_EVENT.Renewal,
  TEST_EVENT.Failed,
  TEST_EVENT.TriesEnded,
  TEST_EVENT.Refund,
  TEST_EVENT.Dispute
] as const satisfies readonly TestEventKind[]

/** A button whose words wrap on a phone rather than pass its width. */
const WRAPS = 'h-auto min-h-8 py-1.5 whitespace-normal text-left'

/** The key of an offer among the choices of a change: a plan and a period of the catalog. */
const choiceOf = ({ planId, period }: Pick<TestOfferItem, 'planId' | 'period'>): string => `${planId}/${period}`

/**
 * The page of test payments (task 17.15): the gateway's test store, marked as such on every step, with its test cards; what may be bought there,
 * daily products too; the admin's own test subscription with its change, its cancellation and the events a test card cannot bring; a test trial;
 * the one press that ends the test; and every event of the admin's test subscriptions with what the service made of it, nothing personal shown.
 */
export function TestPaymentsPanel({
  initial,
  timeZone,
  returned
}: {
  initial: AdminTestPayments
  timeZone: string
  /** The admin came back from the test store's page. */
  returned: boolean
}): JSX.Element {
  const t = useTranslations('AdminTestPayments')
  const { time } = useZonedTime(timeZone)
  const choiceId = useId()
  const [view, setView] = useState(initial)
  const [api] = useState(() => createApiClient())
  const choices = view.offers.filter(({ offer }) => offer === null)
  const [choice, setChoice] = useState(choices[0] === undefined ? '' : choiceOf(choices[0]))
  const form = useApiForm({
    schema: ACTION,
    send: (action: Action): Promise<{ data?: AdminTestPayments | Checkout; error?: unknown }> => {
      switch (action.kind) {
        case 'read':
          return api.GET('/admin/billing/test')
        case 'checkout':
          return api.POST('/admin/billing/test/checkout', {
            body: { planId: action.offer.planId, period: action.offer.period, offer: action.offer.offer }
          })
        case 'change':
          return api.PUT('/admin/billing/test/subscription', { body: { planId: action.planId, period: action.period } })
        case 'cancel':
          return api.DELETE('/admin/billing/test/subscription')
        case 'end':
          return api.POST('/admin/billing/test/end')
        case 'event':
          return api.POST('/admin/billing/test/events', { body: { kind: action.event } })
        case 'trial':
          return api.POST('/admin/billing/test/trial')
      }
    },
    onSuccess: (_action, answer) => {
      if ('url' in answer) browser.goTo(answer.url)
      else setView(answer)
    }
  })
  const planName = (planId: string): string => (t.has(`plans.${planId}`) ? t(`plans.${planId}`) : planId)
  const limits = (names: readonly LimitName[]): string => names.map((name) => t(`limit.${name}`)).join(', ')
  const offerName = (offer: Pick<TestOfferItem, 'planId' | 'period' | 'offer'>): string =>
    offer.offer === null
      ? t(`offer.${offer.period}`, { plan: planName(offer.planId) })
      : t(`offer.${offer.offer}`, { plan: planName(offer.planId) })
  const held = view.subscription
  const chosen = choices.find((each) => choiceOf(each) === choice)
  return (
    <div className="grid gap-6">
      <div
        data-testid="test-mode"
        role="note"
        className="grid gap-1 rounded-lg border-2 border-dashed border-amber-500 p-4 text-sm wrap-anywhere"
      >
        <p className="font-semibold">{t('testMode')}</p>
        <p>
          {t('cards', { succeeds: TEST_CARDS.succeeds, declined: TEST_CARDS.declined, noFunds: TEST_CARDS.noFunds })}
        </p>
      </div>
      {returned && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          <span>{t('returned')}</span>
          <Button
            className={WRAPS}
            variant="outline"
            size="sm"
            disabled={form.pending}
            onClick={() => {
              void form.run({ kind: 'read' })
            }}
          >
            {t('refresh')}
          </Button>
        </div>
      )}
      {!view.store && (
        <p role="status" data-testid="no-test-store" className="text-sm font-medium">
          {t('noStore')}
        </p>
      )}
      <FormFailure failure={form.failure} />
      <SettingsCard title={t('planTitle')} lead={t('planLead')}>
        <p data-testid="test-plan-now" className="text-sm font-medium">
          {t('planNow', { plan: planName(view.plan) })}
        </p>
        <p data-testid="test-plan-after" className="text-sm">
          {t('planAfter', { plan: planName(view.planAfterTest) })}
        </p>
        {view.lowerAfterTest.length > 0 && (
          <p data-testid="test-lower-after" className="text-sm text-amber-700 dark:text-amber-400">
            {t('lowerAfter', { limits: limits(view.lowerAfterTest) })}
          </p>
        )}
        {(held !== null || view.trialEndsAt !== null) && (
          <div>
            <Button
              className={WRAPS}
              variant="destructive"
              disabled={form.pending}
              onClick={() => {
                void form.run({ kind: 'end' })
              }}
            >
              <PendingLabel pending={form.pending} label={t('end')} pendingLabel={t('working')} />
            </Button>
          </div>
        )}
      </SettingsCard>
      {held === null ? (
        <SettingsCard title={t('buyTitle')} lead={t('buyLead')}>
          <ul className="grid gap-3">
            {view.offers.map((offer) => (
              <li
                key={`${choiceOf(offer)}/${offer.offer ?? 'plan'}`}
                className="grid gap-2 rounded-md border p-3 sm:flex sm:items-center sm:justify-between"
              >
                <span className="grid min-w-0 gap-0.5 text-sm">
                  <span className="font-medium">{offerName(offer)}</span>
                  <span className="text-muted-foreground">
                    {offer.offer === null
                      ? t(`price.${offer.period}`, { price: formatUsd(offer.amountCents) })
                      : offer.trialDays === 0
                        ? t('price.day', { price: formatUsd(offer.amountCents) })
                        : t('price.dayAfterTrial', { price: formatUsd(offer.amountCents), days: offer.trialDays })}
                  </span>
                  {offer.lowerLimits.length > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {t('lower', { limits: limits(offer.lowerLimits) })}
                    </span>
                  )}
                </span>
                <Button
                  className={WRAPS}
                  size="sm"
                  disabled={form.pending || !view.store}
                  onClick={() => {
                    void form.run({ kind: 'checkout', offer })
                  }}
                >
                  {t('buy', { offer: offerName(offer) })}
                </Button>
              </li>
            ))}
          </ul>
        </SettingsCard>
      ) : (
        <SettingsCard title={t('subscriptionTitle')} lead={t('subscriptionLead')}>
          <dl
            data-testid="test-subscription"
            className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm wrap-anywhere"
          >
            <dt className="text-muted-foreground">{t('field.plan')}</dt>
            <dd>{offerName({ planId: held.planId, period: held.period, offer: held.testOffer })}</dd>
            <dt className="text-muted-foreground">{t('field.state')}</dt>
            <dd data-testid="test-subscription-state">{t(`state.${held.state}`)}</dd>
            <dt className="text-muted-foreground">{t('field.periodEnd')}</dt>
            <dd>{held.periodEnd === null ? t('unknown') : time(held.periodEnd)}</dd>
            {held.next !== null && (
              <>
                <dt className="text-muted-foreground">{t('field.next')}</dt>
                <dd>{offerName({ ...held.next, offer: held.testOffer })}</dd>
              </>
            )}
          </dl>
          {held.state !== SUBSCRIPTION_STATE.Ending && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid w-full min-w-0 gap-1 sm:w-auto">
                <label htmlFor={choiceId} className="text-sm font-medium">
                  {t('changeTo')}
                </label>
                <select
                  id={choiceId}
                  value={choice}
                  onChange={(event) => {
                    setChoice(event.target.value)
                  }}
                  className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
                >
                  {choices.map((each) => (
                    <option key={choiceOf(each)} value={choiceOf(each)}>
                      {offerName(each)}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                className={WRAPS}
                variant="outline"
                disabled={form.pending || chosen === undefined}
                onClick={() => {
                  if (chosen !== undefined)
                    void form.run({ kind: 'change', planId: chosen.planId, period: chosen.period })
                }}
              >
                {t('change')}
              </Button>
              <Button
                className={WRAPS}
                variant="outline"
                disabled={form.pending}
                onClick={() => {
                  void form.run({ kind: 'cancel' })
                }}
              >
                {t('cancel')}
              </Button>
            </div>
          )}
          <div className="grid gap-2">
            <p className="text-sm font-medium">{t('sendTitle')}</p>
            <div className="flex flex-wrap gap-2">
              {EVENTS.map((event) => (
                <Button
                  className={WRAPS}
                  key={event}
                  size="sm"
                  variant="outline"
                  disabled={form.pending}
                  onClick={() => {
                    void form.run({ kind: 'event', event })
                  }}
                >
                  {t(`send.${event}`)}
                </Button>
              ))}
            </div>
          </div>
        </SettingsCard>
      )}
      <SettingsCard title={t('trialTitle')} lead={t('trialLead')}>
        {view.trialEndsAt === null ? (
          <div>
            <Button
              className={WRAPS}
              variant="outline"
              disabled={form.pending}
              onClick={() => {
                void form.run({ kind: 'trial' })
              }}
            >
              {t('startTrial')}
            </Button>
          </div>
        ) : (
          <p data-testid="test-trial" className="text-sm">
            {t('trialRunning', { when: time(view.trialEndsAt) })}
          </p>
        )}
      </SettingsCard>
      <SettingsCard title={t('eventsTitle')} lead={t('eventsLead')}>
        {view.events.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noEvents')}</p>
        ) : (
          <ol data-testid="test-events" className="grid gap-2">
            {view.events.map((event) => (
              <li key={event.id} className="grid gap-1 rounded-md border p-3 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <code className="font-medium wrap-anywhere">{event.gatewayKind}</code>
                  <span>{t('eventKind', { kind: event.kind })}</span>
                  {event.madeHere && <span className="rounded bg-secondary px-1.5 text-xs">{t('madeHere')}</span>}
                </span>
                <span className="text-muted-foreground">
                  {t('eventAt', {
                    occurred: time(event.occurredAt),
                    outcome: t(`outcome.${event.outcome ?? 'waiting'}`)
                  })}
                </span>
                <details>
                  <summary className="cursor-pointer">{t('payload')}</summary>
                  <pre className="max-h-96 overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap wrap-anywhere">
                    {JSON.stringify(event.payload, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
        )}
      </SettingsCard>
    </div>
  )
}
