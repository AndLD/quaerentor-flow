'use client'

import {
  type AdminSubscription,
  BILLING_EMAIL_MIN,
  type BillingList,
  type BillingSearch,
  billingSearchSchema,
  PAYMENT_MODE,
  type PaymentMode,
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
import { BillingUserCard } from './billing-user-card'
import { subscriptionColumns } from './billing-columns'

const MODES = [PAYMENT_MODE.Live, PAYMENT_MODE.Test] as const
const STATES = Object.values(SUBSCRIPTION_STATE)

/** The call that reads one user's billing: the user is chosen from the list, so the body is their id alone. */
const openSchema = z.strictObject({ userId: z.uuid() })

/**
 * The subscriptions and the payments for the admins who help users (task 17.8): a list of one mode at a time, live or test, each said in words
 * and marked by colour, a filter by state and by a part of the email, and one user's billing under it. No card is shown, since the service holds none.
 */
export function BillingPanel({ first, timeZone }: { first: BillingList; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBilling')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [mode, setMode] = useState<PaymentMode>(PAYMENT_MODE.Live)
  const [state, setState] = useState('')
  const [email, setEmail] = useState('')
  // The search that the list answers: "show more" asks for the next page of it, not of what is typed now
  const [asked, setAsked] = useState<BillingSearch>({ mode: PAYMENT_MODE.Live })
  const [list, setList] = useState(first)
  const [user, setUser] = useState<UserBilling | null>(null)
  const found = useApiForm({
    schema: billingSearchSchema,
    send: (body) => api.POST('/admin/billing/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setList(answer)
      setMode(body.mode)
      setUser(null)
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
      setUser(answer)
    }
  })
  const body = (chosen: PaymentMode): unknown => {
    const known = subscriptionStateSchema.safeParse(state)
    return {
      mode: chosen,
      ...(known.success && { state: known.data }),
      ...(email.trim() !== '' && { email })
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
      <div role="group" aria-label={t('modeLabel')} className="flex flex-wrap gap-2">
        {MODES.map((each) => (
          <Button
            key={each}
            variant={asked.mode === each ? 'default' : 'outline'}
            aria-pressed={asked.mode === each}
            disabled={found.pending}
            onClick={() => {
              void found.run(body(each))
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
          asked.mode === PAYMENT_MODE.Test
            ? 'rounded-md border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950'
            : 'text-sm text-muted-foreground'
        }
      >
        {t(`modeNote.${asked.mode}`)}
      </p>
      <form
        noValidate
        role="search"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void found.run(body(mode))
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
        <TextField
          name="email"
          type="search"
          label={t('emailLabel')}
          hint={t('emailHint', { min: BILLING_EMAIL_MIN })}
          value={email}
          error={found.invalid.includes('email') ? t('emailError', { min: BILLING_EMAIL_MIN }) : undefined}
          onChange={(event) => {
            setEmail(event.target.value)
          }}
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
        />
        <FormFailure failure={found.failure} />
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
      {user !== null && <BillingUserCard billing={user} timeZone={timeZone} />}
    </div>
  )
}
