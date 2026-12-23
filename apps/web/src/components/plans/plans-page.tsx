import { type Limits, type Plans, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Link } from '@/i18n/navigation'
import { CHECKOUT_PLANS, LANDING_PLANS, PLAN_LIMIT_ROWS, SITE_PATH } from '@/lib/site/pages'

type LandingPlan = (typeof LANDING_PLANS)[number]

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

/** What a plan card ends with: the start for the free plan, the choice for the paid ones, a line for the plan that comes with the contact form. */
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
  return <p className="text-sm text-muted-foreground">{t('contact')}</p>
}

/**
 * The plans page (task 14.7), a stub that phase 17's billing replaces: the plans of the landing page in their order, each with the limits
 * the code defines for it (those the API lists) or the line that its limits come with the payments.
 */
export function PlansPage({ plans }: { plans: Plans }): JSX.Element {
  const t = useTranslations('Plans')
  const names = useTranslations('Landing.plans')
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {LANDING_PLANS.map((plan) => {
          const defined = plans.plans.find((candidate) => candidate.id === plan)
          const name = names(`${plan}.title`)
          return (
            <li key={plan}>
              <Card className="h-full gap-4 py-5">
                <CardHeader>
                  <h2 className="text-lg font-semibold">{name}</h2>
                  <CardDescription>{names(`${plan}.text`)}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  {defined === undefined ? (
                    plan === 'custom' ? null : (
                      <p className="text-sm text-muted-foreground">{t('soon')}</p>
                    )
                  ) : (
                    <LimitList limits={defined.limits} />
                  )}
                  <PlanAction plan={plan} name={name} />
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
