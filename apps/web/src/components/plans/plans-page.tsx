import { CUSTOM_PLAN_ID, type Limits, type MyTrial, type Plan, type Plans, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { ContactSalesForm } from '@/components/plans/contact-sales-form'
import { TrialCard } from '@/components/plans/trial-card'
import { Link } from '@/i18n/navigation'
import { formatUsd } from '@/lib/plans/money'
import { CHECKOUT_PLANS, LANDING_PLANS, PLAN_LIMIT_ROWS, SITE_PATH } from '@/lib/site/pages'

type LandingPlan = (typeof LANDING_PLANS)[number]

/** The price of a plan for a month and for a year, in dollars; nothing for a plan that has none (the free plan's). */
function Prices({ prices }: { prices: Plan['prices'] }): JSX.Element | null {
  const t = useTranslations('Plans')
  if (prices.month === null || prices.year === null) return null
  return (
    <p data-testid="plan-price" className="text-sm font-semibold">
      {t('price', { month: formatUsd(prices.month.amountCents), year: formatUsd(prices.year.amountCents) })}
    </p>
  )
}

/** The limits a plan gives, each with its name, a number of days with its unit, and "no limit" for the ones that have none. */
function LimitList({ limits }: { limits: Limits }): JSX.Element {
  const t = useTranslations('Plans')
  return (
    <dl aria-label={t('limits.label')} className="grid gap-2 text-sm">
      {PLAN_LIMIT_ROWS.map((row) => {
        const value = limits[row]
        return (
          <div key={row} className="flex items-baseline justify-between gap-4">
            <dt className="text-muted-foreground">{t(`limits.${row}`)}</dt>
            <dd className="font-semibold">
              {value === UNLIMITED ? t('unlimited') : row === 'retentionDays' ? t('days', { count: value }) : value}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** What a plan card ends with: the start for the free plan, the choice for the paid ones, the contact form for the plan that is agreed with each customer (task 17.10). */
function PlanAction({ plan, name }: { plan: LandingPlan; name: string }): JSX.Element {
  const t = useTranslations('Plans')
  if (plan === 'free') {
    return (
      <Button asChild>
        <Link href={SITE_PATH.SignUp}>{t('startFree')}</Link>
      </Button>
    )
  }
  if (CHECKOUT_PLANS.some((paid) => paid === plan)) {
    return (
      <Button asChild variant="outline">
        <Link href={`${SITE_PATH.Checkout}?plan=${plan}`}>{t('choose', { plan: name })}</Link>
      </Button>
    )
  }
  return <ContactSalesForm />
}

/**
 * The plans page: the plans an admin shows, in the order an admin set, each with its limits and its prices as the API lists them (tasks 14.7 and 17.2). The
 * card "Contact sales" is one of them only while an admin shows it, and has a form in place of limits and prices (task 17.10). The built-in plans have their
 * words in every language; a plan that is not one of them has the name an admin gave it. A buyer whom the gateway sent back after paying is told that the plan follows
 * (task 17.3). A signed-in person sees where they stand with the trial of Pro, and a visitor what it is (task 17.4).
 */
export function PlansPage({
  plans,
  paid = false,
  trial = null,
  timeZone = 'UTC'
}: {
  plans: Plans
  paid?: boolean
  /** Where the signed-in person stands with the trial (task 17.4); none for a visitor. */
  trial?: MyTrial | null
  timeZone?: string
}): JSX.Element {
  const t = useTranslations('Plans')
  const names = useTranslations('Landing.plans')
  const cards: readonly { id: string; plan: Plan }[] = plans.plans.map((plan) => ({ id: plan.id, plan }))
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      {paid && (
        <p role="status" data-testid="checkout-done" className="rounded-lg border p-4">
          {t('paid')}
        </p>
      )}
      <TrialCard trial={trial} timeZone={timeZone} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ id, plan }) => {
          const known = LANDING_PLANS.some((each) => each === id)
          const name = known ? names(`${id as LandingPlan}.title`) : plan.name
          return (
            <li key={id}>
              <Card className="h-full gap-4 py-5">
                <CardHeader>
                  <h2 className="text-lg font-semibold">{name}</h2>
                  {known && <CardDescription>{names(`${id as LandingPlan}.text`)}</CardDescription>}
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  {id !== CUSTOM_PLAN_ID && (
                    <div className="grid gap-3">
                      <Prices prices={plan.prices} />
                      <LimitList limits={plan.limits} />
                    </div>
                  )}
                  <PlanAction plan={id as LandingPlan} name={name} />
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
