import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { CHECKOUT_PLANS, SITE_PATH } from '@/lib/site/pages'

export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number]

/** The plan a visitor chose on the plans page, or none for a value that is no paid plan. */
export function checkoutPlanOf(value: string | string[] | undefined): CheckoutPlan | null {
  return CHECKOUT_PLANS.find((plan) => plan === value) ?? null
}

/**
 * The checkout (task 14.7), a stub that phase 17's billing replaces: it names the plan chosen and says that payments come later, and takes
 * no payment, no card and no address.
 */
export function CheckoutPage({ plan }: { plan: CheckoutPlan | null }): JSX.Element {
  const t = useTranslations('Checkout')
  const names = useTranslations('Landing.plans')
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-3xl">{t('title')}</h1>
      <p className="font-medium">{plan === null ? t('none') : t('chosen', { plan: names(`${plan}.title`) })}</p>
      <p role="status" className="rounded-lg border border-dashed p-4 text-muted-foreground">
        {t('later')}
      </p>
      <p className="text-sm text-muted-foreground">{t('free')}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={SITE_PATH.Plans}>{t('seePlans')}</Link>
        </Button>
        <Button asChild>
          <Link href={SITE_PATH.SignUp}>{t('startFree')}</Link>
        </Button>
      </div>
    </div>
  )
}
