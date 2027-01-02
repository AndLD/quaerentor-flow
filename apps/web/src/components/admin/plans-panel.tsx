'use client'

import {
  type AdminPlan,
  changePlanSchema,
  CUSTOM_PLAN_ID,
  MOST_PLAN_NAME,
  planOrderSchema,
  type SalesRequest,
  setPlanPricesSchema,
  suggestedYearCents
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { PlanLimitsForm } from '@/components/admin/defaults/plan-limits-form'
import { SalesRequestsCard } from '@/components/admin/sales-requests-card'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { centsOf, dollarsOf, formatUsd, MOST_PRICE_DOLLARS } from '@/lib/plans/money'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/**
 * The plans of the service (task 17.2): each in a card with its place in the order, its name and whether the website shows it, its prices for a month
 * and a year, and its limits. A changed price is a new price that applies only to subscriptions that begin from now.
 */
export function PlansPanel({
  initial,
  requests,
  timeZone
}: {
  initial: readonly AdminPlan[]
  /** The requests of the form "Contact sales" that wait for an answer (task 17.10). */
  requests: readonly SalesRequest[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminPlans')
  const [api] = useState(() => createApiClient())
  const [plans, setPlans] = useState(initial)
  const replaced = (plan: AdminPlan): void => {
    setPlans((current) => current.map((each) => (each.id === plan.id ? plan : each)))
  }
  const order = useApiForm({
    schema: planOrderSchema,
    send: (body) => api.PUT('/admin/plans-order', { body }),
    onSuccess: (_body, answer) => {
      setPlans(answer.plans)
    }
  })
  const move = (index: number, by: -1 | 1): void => {
    const ids = plans.map(({ id }) => id)
    const [moved] = ids.splice(index, 1)
    ids.splice(index + by, 0, moved ?? '')
    void order.run({ ids })
  }
  return (
    <div className="grid gap-6">
      <FormFailure failure={order.failure} />
      {plans.map((plan, index) => (
        <PlanCard
          key={plan.id}
          plan={plan}
          timeZone={timeZone}
          first={index === 0}
          last={index === plans.length - 1}
          busy={order.pending}
          onMove={(by) => {
            move(index, by)
          }}
          onChanged={replaced}
        />
      ))}
      <p className="text-sm text-muted-foreground">{t('orderNote')}</p>
      <SalesRequestsCard initial={requests} timeZone={timeZone} />
    </div>
  )
}

function PlanCard({
  plan,
  timeZone,
  first,
  last,
  busy,
  onMove,
  onChanged
}: {
  plan: AdminPlan
  timeZone: string
  first: boolean
  last: boolean
  busy: boolean
  onMove: (by: -1 | 1) => void
  onChanged: (plan: AdminPlan) => void
}): JSX.Element {
  const t = useTranslations('AdminPlans')
  return (
    <SettingsCard
      title={plan.name}
      id={`plan-${plan.id}`}
      lead={t(plan.paid ? 'paidLead' : plan.id === CUSTOM_PLAN_ID ? 'customLead' : 'freeLead', { id: plan.id })}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{t('place', { position: plan.position })}</span>
        <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
          {plan.visible ? t('shown') : t('hidden')}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || first}
          aria-label={t('moveUp', { name: plan.name })}
          onClick={() => {
            onMove(-1)
          }}
        >
          {t('up')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || last}
          aria-label={t('moveDown', { name: plan.name })}
          onClick={() => {
            onMove(1)
          }}
        >
          {t('down')}
        </Button>
      </div>
      <DetailsForm plan={plan} onChanged={onChanged} />
      {plan.paid ? (
        <PricesForm plan={plan} timeZone={timeZone} onChanged={onChanged} />
      ) : (
        <p>{t(plan.id === CUSTOM_PLAN_ID ? 'customNoPrice' : 'noPrice')}</p>
      )}
      <PlanLimitsForm id={plan.id} name={plan.name} limits={plan.limits} page="plans" />
    </SettingsCard>
  )
}

/** The name of a plan and whether the website shows it. */
function DetailsForm({ plan, onChanged }: { plan: AdminPlan; onChanged: (plan: AdminPlan) => void }): JSX.Element {
  const t = useTranslations('AdminPlans.details')
  const [api] = useState(() => createApiClient())
  const [name, setName] = useState(plan.name)
  const [visible, setVisible] = useState(plan.visible)
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: changePlanSchema,
    send: (body) => api.PUT('/admin/plans/{planId}', { params: { path: { planId: plan.id } }, body }),
    onSuccess: (_body, answer) => {
      setSaved(true)
      onChanged(answer.plan)
    }
  })
  return (
    <form
      noValidate
      aria-label={t('form', { name: plan.name })}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run({ name, visible })
      }}
    >
      <TextField
        name={`${plan.id}-name`}
        label={t('name')}
        value={name}
        error={form.invalid.includes('name') ? t('nameError', { max: MOST_PLAN_NAME }) : undefined}
        onChange={(event) => {
          setSaved(false)
          setName(event.target.value)
        }}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={visible}
          onChange={(event) => {
            setSaved(false)
            setVisible(event.target.checked)
          }}
        />
        {t('visible')}
      </label>
      <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      {saved && <p role="status">{t('saved', { name: plan.name })}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}

/** The prices of a paid plan for a month and a year, in dollars: what is now, what it costs from now, and whether the gateway knows it. */
function PricesForm({
  plan,
  timeZone,
  onChanged
}: {
  plan: AdminPlan
  timeZone: string
  onChanged: (plan: AdminPlan) => void
}): JSX.Element {
  const t = useTranslations('AdminPlans.prices')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const { month, year } = plan.prices
  const [monthText, setMonthText] = useState(month === null ? '' : dollarsOf(month.amountCents))
  const [yearText, setYearText] = useState(year === null ? '' : dollarsOf(year.amountCents))
  const [saved, setSaved] = useState(false)
  const form = useApiForm({
    schema: setPlanPricesSchema,
    send: (body) => api.PUT('/admin/plans/{planId}/prices', { params: { path: { planId: plan.id } }, body }),
    onSuccess: (_body, answer) => {
      setSaved(true)
      onChanged(answer.plan)
    }
  })
  const error = t('error', { max: MOST_PRICE_DOLLARS })
  return (
    <form
      noValidate
      aria-label={t('form', { name: plan.name })}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(false)
        void form.run({ monthCents: centsOf(monthText), yearCents: centsOf(yearText) })
      }}
    >
      <h3 className="font-semibold">{t('title')}</h3>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      {month !== null && year !== null && (
        <p data-testid={`plan-${plan.id}-now`} className="text-sm">
          {t('now', {
            month: formatUsd(month.amountCents),
            year: formatUsd(year.amountCents),
            since: time(month.since > year.since ? month.since : year.since)
          })}{' '}
          {month.atGateway && year.atGateway ? t('atGateway') : t('notAtGateway')}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name={`${plan.id}-month`}
          label={t('month')}
          inputMode="decimal"
          value={monthText}
          error={form.invalid.includes('monthCents') ? error : undefined}
          onChange={(event) => {
            setSaved(false)
            setMonthText(event.target.value)
          }}
        />
        <TextField
          name={`${plan.id}-year`}
          label={t('year')}
          inputMode="decimal"
          value={yearText}
          error={form.invalid.includes('yearCents') ? error : undefined}
          onChange={(event) => {
            setSaved(false)
            setYearText(event.target.value)
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const cents = centsOf(monthText)
            if (!Number.isNaN(cents)) setYearText(dollarsOf(suggestedYearCents(cents)))
          }}
        >
          {t('half')}
        </Button>
      </div>
      <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
      {saved && <p role="status">{t('saved', { name: plan.name })}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
