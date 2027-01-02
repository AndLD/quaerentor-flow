'use client'

import {
  type AdminPromoCode,
  type AdminPromoCodes,
  API_ERROR_CODE,
  changePromoCodeSchema,
  createPromoCodeSchema,
  MOST_FREE_MONTHS,
  PROMO_KIND,
  PROMO_SPAN,
  type PromoKind,
  type PromoSpan,
  type PromoState
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { centsOf, formatUsd } from '@/lib/plans/money'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { zonedInputToIso } from '@/lib/time/zoned-input'

/** The lowest amount of a payment the gateway takes, in cents, which the page says (`LOWEST_PRICE_CENTS` of the prices). */
const LOWEST_PAYMENT_CENTS = 100

const KINDS = [PROMO_KIND.Percent, PROMO_KIND.Amount, PROMO_KIND.Months] as const satisfies readonly PromoKind[]
const SPANS = [PROMO_SPAN.First, PROMO_SPAN.Payments, PROMO_SPAN.Forever] as const satisfies readonly PromoSpan[]

/** The colour of a state: a code that works is plain, the others are muted so that the list reads at a glance. */
const STATE_CLASS: Readonly<Record<PromoState, string>> = {
  active: 'text-foreground',
  disabled: 'text-muted-foreground',
  expired: 'text-muted-foreground',
  used_up: 'text-muted-foreground'
}

/**
 * The promo codes of the admin area (task 17.5): a form that makes a code (a percent off, cents off or free months, for the first payment, a number
 * of payments or every one, with an end and a number of uses), and the list of the codes with their states and uses, each of which can be switched
 * off and on. A code's discount never changes once made. The counts include the test payments of the gateway until 17.15 leaves them out.
 */
export function PromoCodesPanel({ initial, timeZone }: { initial: AdminPromoCodes; timeZone: string }): JSX.Element {
  const t = useTranslations('AdminPromoCodes')
  const [codes, setCodes] = useState(initial.codes)
  const replace = (changed: AdminPromoCode): void => {
    setCodes((held) => held.map((each) => (each.id === changed.id ? changed : each)))
  }
  return (
    <div className="grid gap-6">
      <NewCodeCard
        timeZone={timeZone}
        onMade={(made) => {
          setCodes((held) => [made, ...held])
        }}
      />
      <SettingsCard title={t('listTitle')} lead={t('testNote')}>
        {codes.length === 0 ? (
          <p data-testid="promo-empty" className="text-sm text-muted-foreground">
            {t('empty')}
          </p>
        ) : (
          <ul className="grid gap-3" data-testid="promo-list">
            {codes.map((code) => (
              <CodeRow key={code.id} code={code} timeZone={timeZone} onChanged={replace} />
            ))}
          </ul>
        )}
      </SettingsCard>
    </div>
  )
}

function NewCodeCard({ timeZone, onMade }: { timeZone: string; onMade: (code: AdminPromoCode) => void }): JSX.Element {
  const t = useTranslations('AdminPromoCodes')
  const kindId = useId()
  const spanId = useId()
  const api = createApiClient()
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<PromoKind>(PROMO_KIND.Percent)
  const [value, setValue] = useState('')
  const [span, setSpan] = useState<PromoSpan>(PROMO_SPAN.First)
  const [payments, setPayments] = useState('')
  const [expires, setExpires] = useState('')
  const [maxUses, setMaxUses] = useState('')
  const [note, setNote] = useState('')
  const [unreadable, setUnreadable] = useState<readonly string[]>([])
  const [exists, setExists] = useState(false)
  const months = kind === PROMO_KIND.Months
  const form = useApiForm({
    schema: createPromoCodeSchema,
    send: (body) => api.POST('/admin/promo-codes', { body }),
    onSuccess: (_body, answer) => {
      onMade(answer.code)
      setCode('')
      setValue('')
      setPayments('')
      setExpires('')
      setMaxUses('')
      setNote('')
    },
    // A second code of one name is the one refusal the form answers in its own words
    onRefused: (failure) => {
      setExists(failure === API_ERROR_CODE.PromoCodeExists)
      return failure === API_ERROR_CODE.PromoCodeExists
    }
  })
  function send(): void {
    const amount = kind === PROMO_KIND.Amount ? centsOf(value) : Number(value)
    const endsAt = expires === '' ? null : zonedInputToIso(expires, timeZone)
    const bad = [
      ...(expires !== '' && endsAt === null ? ['expiresAt'] : []),
      ...(Number.isNaN(amount) ? ['value'] : [])
    ]
    setUnreadable(bad)
    setExists(false)
    if (bad.length > 0) return
    void form.run({
      code,
      kind,
      value: amount,
      span: months ? PROMO_SPAN.First : span,
      payments: !months && span === PROMO_SPAN.Payments ? Number(payments) : null,
      expiresAt: endsAt,
      maxUses: maxUses === '' ? null : Number(maxUses),
      note
    })
  }
  return (
    <SettingsCard title={t('newTitle')} lead={t('lead')}>
      <p className="text-sm text-muted-foreground">{t('lowest', { lowest: formatUsd(LOWEST_PAYMENT_CENTS) })}</p>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <TextField
          name="code"
          label={t('code')}
          hint={t('codeHint')}
          value={code}
          autoComplete="off"
          error={exists ? t('exists') : form.invalid.includes('code') ? t('codeHint') : undefined}
          onChange={(event) => {
            setCode(event.target.value)
          }}
        />
        <div className="grid content-start gap-1">
          <label htmlFor={kindId} className="text-sm font-medium">
            {t('kind')}
          </label>
          <Select
            id={kindId}
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as PromoKind)
            }}
          >
            {KINDS.map((each) => (
              <option key={each} value={each}>
                {t(`kinds.${each}`)}
              </option>
            ))}
          </Select>
        </div>
        <TextField
          name="value"
          inputMode="decimal"
          label={
            kind === PROMO_KIND.Percent
              ? t('valuePercent')
              : kind === PROMO_KIND.Amount
                ? t('valueAmount')
                : t('valueMonths', { most: MOST_FREE_MONTHS })
          }
          value={value}
          error={unreadable.includes('value') || form.invalid.includes('value') ? t('amountError') : undefined}
          onChange={(event) => {
            setValue(event.target.value)
          }}
        />
        {months ? (
          <div className="grid gap-1 self-end text-sm text-muted-foreground">
            <p>{t('monthsSpan')}</p>
            <p data-testid="free-months-note">{t('freeMonthsNote', { lowest: formatUsd(LOWEST_PAYMENT_CENTS) })}</p>
          </div>
        ) : (
          <div className="grid content-start gap-1">
            <label htmlFor={spanId} className="text-sm font-medium">
              {t('span')}
            </label>
            <Select
              id={spanId}
              value={span}
              onChange={(event) => {
                setSpan(event.target.value as PromoSpan)
              }}
            >
              {SPANS.map((each) => (
                <option key={each} value={each}>
                  {t(`spans.${each}`)}
                </option>
              ))}
            </Select>
          </div>
        )}
        {!months && span === PROMO_SPAN.Payments && (
          <TextField
            name="payments"
            inputMode="numeric"
            label={t('payments')}
            value={payments}
            error={form.invalid.includes('payments') ? t('payments') : undefined}
            onChange={(event) => {
              setPayments(event.target.value)
            }}
          />
        )}
        <TextField
          name="expiresAt"
          type="datetime-local"
          label={t('expires')}
          hint={t('zone', { zone: timeZone })}
          value={expires}
          error={unreadable.includes('expiresAt') ? t('timeError') : undefined}
          onChange={(event) => {
            setExpires(event.target.value)
          }}
        />
        <TextField
          name="maxUses"
          inputMode="numeric"
          label={t('maxUses')}
          value={maxUses}
          error={form.invalid.includes('maxUses') ? t('maxUses') : undefined}
          onChange={(event) => {
            setMaxUses(event.target.value)
          }}
        />
        <div className="md:col-span-2">
          <TextField
            name="note"
            label={t('note')}
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
            }}
          />
        </div>
        <div className="grid gap-3 md:col-span-2">
          <FormFailure failure={form.failure} />
          <div>
            <SubmitButton pending={form.pending} label={t('create')} pendingLabel={t('creating')} />
          </div>
        </div>
      </form>
    </SettingsCard>
  )
}

function CodeRow({
  code,
  timeZone,
  onChanged
}: {
  code: AdminPromoCode
  timeZone: string
  onChanged: (code: AdminPromoCode) => void
}): JSX.Element {
  const t = useTranslations('AdminPromoCodes')
  const { time } = useZonedTime(timeZone)
  const api = createApiClient()
  const form = useApiForm({
    schema: changePromoCodeSchema,
    send: () =>
      api.PUT('/admin/promo-codes/{promoCodeId}', {
        params: { path: { promoCodeId: code.id } },
        body: { active: !code.active }
      }),
    onSuccess: (_body, answer) => {
      onChanged(answer.code)
    }
  })
  const value = code.kind === PROMO_KIND.Amount ? formatUsd(code.value) : String(code.value)
  const appliesTo = code.kind === PROMO_KIND.Months ? 'months' : code.span
  return (
    <li className="grid gap-2 rounded-lg border p-3" data-testid={`promo-${code.code}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-base font-semibold wrap-anywhere" data-selectable>
          {code.code}
        </p>
        <p className={`text-sm font-medium ${STATE_CLASS[code.state]}`} data-testid={`promo-state-${code.code}`}>
          {t(`states.${code.state}`)}
        </p>
      </div>
      <p className="text-sm">
        {t(`rules.${code.kind}`, { value })}, {t(`appliesTo.${appliesTo}`, { count: code.payments ?? code.value })}
      </p>
      <p className="text-sm text-muted-foreground">
        {code.maxUses === null
          ? t('usesNoLimit', { uses: code.uses })
          : t('uses', { uses: code.uses, max: code.maxUses })}
        {code.reserved > 0 && ` · ${t('held', { count: code.reserved })}`}
        {' · '}
        {code.expiresAt === null ? t('noEnd') : t('endsOn', { when: time(code.expiresAt) })}
      </p>
      {code.note !== '' && (
        <p className="text-sm wrap-anywhere" data-selectable>
          {code.note}
        </p>
      )}
      <p className="text-xs text-muted-foreground wrap-anywhere">
        {t('madeBy', { who: code.createdBy?.email ?? '—', when: time(code.createdAt) })}
      </p>
      <FormFailure failure={form.failure} />
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={form.pending}
          onClick={() => {
            void form.run({ active: !code.active })
          }}
        >
          <PendingLabel
            pending={form.pending}
            label={code.active ? t('switchOff') : t('switchOn')}
            pendingLabel={t('working')}
          />
        </Button>
      </div>
    </li>
  )
}
