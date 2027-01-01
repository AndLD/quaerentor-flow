'use client'

import {
  type AdminSubscription,
  BILLING_USER_MIN,
  type BillingList,
  type BillingSearch,
  billingSearchSchema,
  PAYMENT_MODE,
  type PaymentMode,
  PLAN_PERIOD,
  SUBSCRIPTION_STATE,
  subscriptionStateSchema,
  type UserBilling
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SearchButton } from '@/components/account/search-button'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { DataTable } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { BillingComparison } from './billing-comparison'
import { BillingMode } from './billing-mode'
import { subscriptionColumns } from './billing-columns'
import { BillingUserCard } from './billing-user-card'

const STATES = Object.values(SUBSCRIPTION_STATE)
const PERIODS = Object.values(PLAN_PERIOD)

/** The call that reads one user's billing: the user is chosen from the list, so the body is their id alone. */
const openSchema = z.strictObject({ userId: z.uuid() })

/**
 * The list of the subscriptions (task 17.8): one mode at a time, live or test, filtered by state, plan, period and user (an id, or a part of an email),
 * a page at a time, each with its price held, its next payment, the smaller plan that waits and why it ended, and one user's billing under it.
 */
export function BillingSubscriptions({
  first,
  user: ofUser,
  timeZone,
  canCompare
}: {
  first: BillingList
  /** The user the page was opened for from their own page: their id. */
  user: string | null
  timeZone: string
  /** Whether the admin holds `buying.manage`, which the comparison with the gateway asks for. */
  canCompare: boolean
}): JSX.Element {
  const t = useTranslations('AdminBilling')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [state, setState] = useState('')
  const [plan, setPlan] = useState('')
  const [period, setPeriod] = useState('')
  const [who, setWho] = useState(ofUser ?? '')
  // The search that the list answers: "show older" asks for the next page of it, not of what is typed now
  const [asked, setAsked] = useState<BillingSearch>({
    mode: PAYMENT_MODE.Live,
    ...(ofUser !== null && { user: ofUser })
  })
  const [list, setList] = useState(first)
  const [details, setDetails] = useState<UserBilling | null>(null)
  const found = useApiForm({
    schema: billingSearchSchema,
    send: (body) => api.POST('/admin/billing/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setList(answer)
      setDetails(null)
    }
  })
  const more = useApiForm({
    schema: billingSearchSchema,
    send: (body) => api.POST('/admin/billing/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ subscriptions: [...current.subscriptions, ...answer.subscriptions], next: answer.next }))
    }
  })
  const opened = useApiForm({
    schema: openSchema,
    send: ({ userId }) => api.GET('/admin/users/{userId}/billing', { params: { path: { userId } } }),
    onSuccess: (_body, answer) => {
      setDetails(answer)
    }
  })
  const body = (mode: PaymentMode): unknown => {
    const known = subscriptionStateSchema.safeParse(state)
    return {
      mode,
      ...(known.success && { state: known.data }),
      ...(plan.trim() !== '' && { plan }),
      ...(period !== '' && { period }),
      ...(who.trim() !== '' && { user: who })
    }
  }
  const open = ({ user: holder }: AdminSubscription): JSX.Element | null =>
    holder === null ? null : (
      <Button
        variant="outline"
        size="sm"
        disabled={opened.pending}
        onClick={() => {
          void opened.run({ userId: holder.id })
        }}
      >
        <PendingLabel pending={opened.pending} label={t('open')} pendingLabel={t('opening')} />
      </Button>
    )
  const { next } = list
  return (
    <div className="grid gap-6">
      <BillingMode
        mode={asked.mode}
        pending={found.pending}
        onPick={(mode) => {
          void found.run(body(mode))
        }}
      />
      <form
        noValidate
        role="search"
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run(body(asked.mode))
        }}
      >
        <SelectField
          name="state"
          label={t('stateLabel')}
          value={state}
          onChange={(event) => {
            setState(event.target.value)
          }}
        >
          <option value="">{t('anyState')}</option>
          {STATES.map((known) => (
            <option key={known} value={known}>
              {t(`states.${known}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="period"
          label={t('periodLabel')}
          value={period}
          onChange={(event) => {
            setPeriod(event.target.value)
          }}
        >
          <option value="">{t('anyPeriod')}</option>
          {PERIODS.map((known) => (
            <option key={known} value={known}>
              {t(`periods.${known}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          name="plan"
          label={t('planLabel')}
          hint={t('planHint')}
          value={plan}
          onChange={(event) => {
            setPlan(event.target.value)
          }}
        />
        <TextField
          name="user"
          type="search"
          label={t('userLabel')}
          hint={t('userHint', { min: BILLING_USER_MIN })}
          value={who}
          error={found.invalid.includes('user') ? t('userError', { min: BILLING_USER_MIN }) : undefined}
          onChange={(event) => {
            setWho(event.target.value)
          }}
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
        />
        <div className="sm:col-span-2">
          <FormFailure failure={found.failure} />
        </div>
      </form>
      {list.subscriptions.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable
          label={t('table', { mode: t(`modes.${asked.mode}`) })}
          columns={subscriptionColumns(t, zoned, { withUser: true, open })}
          rows={list.subscriptions}
          rowKey={({ id }) => id}
        />
      )}
      {next !== null && (
        <div className="grid gap-2">
          <Button
            variant="outline"
            disabled={more.pending}
            onClick={() => {
              void more.run({ ...asked, after: next })
            }}
          >
            <PendingLabel pending={more.pending} label={t('more')} pendingLabel={t('loading')} />
          </Button>
          <FormFailure failure={more.failure} />
        </div>
      )}
      <FormFailure failure={opened.failure} />
      {details !== null && <BillingUserCard billing={details} timeZone={timeZone} />}
      {details !== null && canCompare && (
        <BillingComparison
          userId={details.user.id}
          onCompared={() => {
            void opened.run({ userId: details.user.id })
          }}
        />
      )}
    </div>
  )
}
