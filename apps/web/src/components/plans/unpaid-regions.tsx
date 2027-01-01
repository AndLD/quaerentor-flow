import { UNPAID_REGIONS, type UnpaidRegion } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'

/** The regions that have no name of their own in the browser's list: the regions of Ukraine, and the Netherlands Antilles, whose code is retired. */
const OWN_NAMES = ['AN', 'UA-43', 'UA-14', 'UA-09', 'UA-65', 'UA-23'] as const satisfies readonly UnpaidRegion[]

type OwnName = (typeof OWN_NAMES)[number]

const isOwn = (region: UnpaidRegion): region is OwnName => OWN_NAMES.some((own) => own === region)

/**
 * Where the gateway takes no payment (task 17.3), said before the payment: the countries by the language's own names, the regions of Ukraine and the
 * retired code by words of the page, in the order of the language.
 */
export function UnpaidRegions({ regions = UNPAID_REGIONS }: { regions?: readonly UnpaidRegion[] }): JSX.Element {
  const t = useTranslations('Checkout')
  const locale = useLocale()
  // A code the language has no name for is shown as it is
  const display = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' })
  const names = regions
    .map((region) => (isOwn(region) ? t(`regions.${region}`) : (display.of(region) ?? region)))
    .sort((a, b) => a.localeCompare(b, locale))
  return (
    <details data-testid="unpaid-regions" className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">{t('unpaidTitle')}</summary>
      <p className="mt-2 text-muted-foreground">{t('unpaidLead')}</p>
      <p className="mt-2 wrap-anywhere">{names.join(', ')}</p>
    </details>
  )
}
