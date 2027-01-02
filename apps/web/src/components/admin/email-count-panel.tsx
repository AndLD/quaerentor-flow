'use client'

import type { EmailCount, EmailCountKind, EmailCountMonth } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { type Column, DataTable } from '@/components/data/data-table'
import { SettingsCard } from '@/components/settings/settings-card'

/** A sum in US dollars, to the hundredth of a cent at most, so that a small price is not rounded to nothing. */
const dollars = (locale: string, amount: number): string =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  }).format(amount)

/**
 * The count of the emails (I-253): what was given to the provider in this month and the twelve before, for each provider apart, with what bounced or was
 * complained of, and an estimate of the cost by the price an admin set. The newest month is shown by kind. There is no person in it.
 */
export function EmailCountPanel({ count }: { count: EmailCount }): JSX.Element {
  const t = useTranslations('AdminEmailCount')
  const locale = useLocale()
  const current = count.months.find(({ provider }) => provider === count.provider) ?? count.months[0]
  const months: [Column<EmailCountMonth>, ...Column<EmailCountMonth>[]] = [
    { key: 'month', heading: t('columns.month'), cell: ({ month }) => month },
    { key: 'provider', heading: t('columns.provider'), cell: ({ provider }) => provider },
    { key: 'sent', heading: t('columns.sent'), cell: ({ sent }) => sent },
    { key: 'bounced', heading: t('columns.bounced'), cell: ({ bounced }) => bounced },
    { key: 'complained', heading: t('columns.complained'), cell: ({ complained }) => complained },
    { key: 'estimate', heading: t('columns.estimate'), cell: ({ estimate }) => dollars(locale, estimate) }
  ]
  const kinds: [Column<EmailCountKind>, ...Column<EmailCountKind>[]] = [
    { key: 'kind', heading: t('columns.kind'), cell: ({ kind }) => <code className="text-xs">{kind}</code> },
    { key: 'sent', heading: t('columns.sent'), cell: ({ sent }) => sent },
    { key: 'bounced', heading: t('columns.bounced'), cell: ({ bounced }) => bounced },
    { key: 'complained', heading: t('columns.complained'), cell: ({ complained }) => complained }
  ]
  return (
    <SettingsCard title={t('title')} lead={t('lead', { provider: count.provider })}>
      {!count.emailsSent && (
        <p role="note" className="rounded-lg border p-3 text-sm text-muted-foreground">
          {t('notSent')}
        </p>
      )}
      <p role="note" className="rounded-lg border p-3 text-sm text-muted-foreground">
        {count.codesCounted ? t('codesCounted') : t('codesNotCounted')}
      </p>
      <dl className="grid gap-2 text-sm sm:grid-cols-[12rem_1fr]">
        <dt className="text-muted-foreground">{t('price')}</dt>
        <dd data-testid="email-price">{t('priceValue', { price: dollars(locale, count.pricePer1000) })}</dd>
        <dt className="text-muted-foreground">{t('warnAt')}</dt>
        <dd data-testid="email-warn-at">{count.warnAt}</dd>
        <dt className="text-muted-foreground">{t('thisMonth')}</dt>
        <dd data-testid="email-this-month">
          {current === undefined
            ? t('noneYet')
            : t('thisMonthValue', { sent: current.sent, estimate: dollars(locale, current.estimate) })}
        </dd>
      </dl>
      {count.months.length === 0 ? (
        <p className="text-muted-foreground">{t('none')}</p>
      ) : (
        <DataTable
          label={t('months')}
          columns={months}
          rows={count.months}
          rowKey={(row) => `${row.month}-${row.provider}`}
        />
      )}
      {current !== undefined && current.kinds.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">{t('byKind', { month: current.month, provider: current.provider })}</h3>
          <DataTable label={t('kinds')} columns={kinds} rows={current.kinds} rowKey={({ kind }) => kind} />
        </div>
      )}
    </SettingsCard>
  )
}
