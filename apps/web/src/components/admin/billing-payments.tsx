'use client'

import {
  BILLING_USER_MIN,
  PAYMENT_MODE,
  PAYMENT_RESULT,
  type PaymentList,
  type PaymentSearch,
  paymentResultSchema,
  paymentSearchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useRef, useState } from 'react'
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
import { paymentColumns } from './billing-columns'
import { BillingMode } from './billing-mode'

const RESULTS = Object.values(PAYMENT_RESULT)

/**
 * The list of the payments (task 17.8): one mode at a time, filtered by result, the days from and to and the user, a page at a time, each with the
 * amount the gateway says it charged (and a word when the event did not tell it), what it was for and its result. An invoice and a refund are made at
 * the gateway, and the page says so.
 */
export function BillingPayments({ user: ofUser, timeZone }: { user: string | null; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminBilling')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [result, setResult] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [who, setWho] = useState(ofUser ?? '')
  const [asked, setAsked] = useState<PaymentSearch>({
    mode: PAYMENT_MODE.Live,
    ...(ofUser !== null && { user: ofUser })
  })
  const [list, setList] = useState<PaymentList | null>(null)
  const found = useApiForm({
    schema: paymentSearchSchema,
    send: (body) => api.POST('/admin/billing/payments/search', { body }),
    onSuccess: (body, answer) => {
      setAsked(body)
      setList(answer)
    }
  })
  const more = useApiForm({
    schema: paymentSearchSchema,
    send: (body) => api.POST('/admin/billing/payments/search', { body }),
    onSuccess: (_body, answer) => {
      setList((current) => ({ payments: [...(current?.payments ?? []), ...answer.payments], next: answer.next }))
    }
  })
  const body = (mode: PaymentSearch['mode']): unknown => {
    const known = paymentResultSchema.safeParse(result)
    return {
      mode,
      ...(known.success && { result: known.data }),
      ...(from !== '' && { from }),
      ...(to !== '' && { to }),
      ...(who.trim() !== '' && { user: who })
    }
  }
  // The first page is asked for when the list is first shown: the totals and the subscriptions come with the page
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void found.run(body(asked.mode))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first page is asked for once
  }, [])
  const next = list?.next ?? null
  return (
    <div className="grid gap-6">
      <BillingMode
        mode={asked.mode}
        pending={found.pending}
        onPick={(mode) => {
          void found.run(body(mode))
        }}
      />
      <p className="text-sm text-muted-foreground">{t('payments.atTheGateway')}</p>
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
          name="result"
          label={t('payments.resultLabel')}
          value={result}
          onChange={(event) => {
            setResult(event.target.value)
          }}
        >
          <option value="">{t('payments.anyResult')}</option>
          {RESULTS.map((known) => (
            <option key={known} value={known}>
              {t(`payments.results.${known}`)}
            </option>
          ))}
        </SelectField>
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
        />
        <TextField
          name="from"
          type="date"
          label={t('payments.fromLabel')}
          value={from}
          onChange={(event) => {
            setFrom(event.target.value)
          }}
        />
        <TextField
          name="to"
          type="date"
          label={t('payments.toLabel')}
          value={to}
          onChange={(event) => {
            setTo(event.target.value)
          }}
          action={<SearchButton pending={found.pending} label={t('search')} pendingLabel={t('searching')} />}
        />
        <div className="sm:col-span-2">
          <FormFailure failure={found.failure} />
        </div>
      </form>
      {list === null ? (
        <p className="text-muted-foreground">{t('loading')}</p>
      ) : list.payments.length === 0 ? (
        <p className="text-muted-foreground">{t('payments.none')}</p>
      ) : (
        <DataTable
          label={t('payments.table', { mode: t(`modes.${asked.mode}`) })}
          columns={paymentColumns(t, zoned)}
          rows={list.payments}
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
    </div>
  )
}
