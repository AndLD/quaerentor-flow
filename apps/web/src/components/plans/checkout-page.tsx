import type { BuyingStatus, Plan } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { CHECKOUT_PLANS, SITE_PATH } from '@/lib/site/pages'
import { CheckoutButton } from './checkout-button'
import { UnpaidRegions } from './unpaid-regions'

export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number]

/** The plan a visitor chose on the plans page, or none for a value that is no paid plan. */
export function checkoutPlanOf(value: string | string[] | undefined): CheckoutPlan | null {
  return CHECKOUT_PLANS.find((plan) => plan === value) ?? null
}

/** What the checkout needs to know: the plan chosen with its prices, whether the visitor may buy now, and whether they are signed in. */
export interface CheckoutState {
  readonly plan: CheckoutPlan | null
  readonly prices: Plan['prices'] | null
  readonly status: BuyingStatus
  readonly signedIn: boolean
}

/**
 * The checkout (tasks 14.7, 17.3): it names the plan chosen and says where the gateway takes no payment, before the payment. While buying is closed
 * for the visitor it says that payments come later and takes nothing; while it is open, a signed-in visitor chooses the period and goes to the
 * gateway's page, and a visitor who is not signed in is asked to sign in first.
 */
export function CheckoutPage({ plan, prices, status, signedIn }: CheckoutState): JSX.Element {
  const t = useTranslations('Checkout')
  const names = useTranslations('Landing.plans')
  const payable = plan !== null && prices !== null && status.open
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-3xl">{t('title')}</h1>
      <p className="font-medium">{plan === null ? t('none') : t('chosen', { plan: names(`${plan}.title`) })}</p>
      {!status.open && (
        <p role="status" className="rounded-lg border border-dashed p-4 text-muted-foreground">
          {t('later')}
        </p>
      )}
      {payable && signedIn && <CheckoutButton planId={plan} prices={prices} />}
      {payable && !signedIn && (
        <p className="rounded-lg border p-4">
          {t('signInFirst')}{' '}
          <Link className="underline" href={SITE_PATH.SignIn}>
            {t('signIn')}
          </Link>
        </p>
      )}
      <UnpaidRegions regions={status.unpaidRegions} />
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
