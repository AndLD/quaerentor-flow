import { type Plans, SUBSCRIPTION_STATE, type Subscription } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { choicesOf } from '@/lib/billing/change-terms'
import type { BillingView } from '@/lib/billing/read-billing'
import { formatUsd } from '@/lib/plans/money'
import { PLAN_CHOICE_PATH } from '@/lib/session/areas'
import { LANDING_PLANS, SITE_PATH } from '@/lib/site/pages'
import { useZonedTime } from '@/lib/time/use-zoned-time'
import { CancelCard } from './cancel-card'
import { ChangePlanCard } from './change-plan-card'
import { CustomerPageCard } from './customer-page-card'

type LandingPlan = (typeof LANDING_PLANS)[number]

/** The name of every plan of the list: the built-in ones have their words in every language, any other the name an admin gave it. */
function namesOf(plans: Plans, names: (key: `${LandingPlan}.title`) => string): Record<string, string> {
  return Object.fromEntries(
    plans.plans.map(({ id, name }) => [
      id,
      LANDING_PLANS.some((each) => each === id) ? names(`${id as LandingPlan}.title`) : name
    ])
  )
}

/** The day the paid period ends, in the person's time zone; nothing when the gateway did not tell it. */
const dayOf = (subscription: Subscription, day: (iso: string) => string): string | null =>
  subscription.periodEnd === null ? null : day(subscription.periodEnd)

/** The day as the messages take it: whether it is known, and the day itself. */
const whenOf = (subscription: Subscription, day: (iso: string) => string): { known: 'yes' | 'no'; when: string } => {
  const found = dayOf(subscription, day)
  return { known: found === null ? 'no' : 'yes', when: found ?? '' }
}

/** What the subscription tells of itself: its plan and price, the next payment, and what waits or ends. */
function SubscriptionSummary({
  subscription,
  names,
  day
}: {
  subscription: Subscription
  names: Readonly<Record<string, string>>
  day: (iso: string) => string
}): JSX.Element {
  const t = useTranslations('Billing.plan')
  const name = (planId: string): string => names[planId] ?? planId
  const when = whenOf(subscription, day)
  const price = formatUsd(subscription.price.amountCents)
  return (
    <div className="grid gap-2 text-sm">
      <p data-testid="current-plan" className="text-base font-medium">
        {t('current', { plan: name(subscription.planId), price, period: subscription.period })}
      </p>
      {subscription.mode === 'test' && <p className="text-muted-foreground">{t('test')}</p>}
      {subscription.state === SUBSCRIPTION_STATE.Active && (
        <p data-testid="next-payment">
          {subscription.next === null
            ? t('nextPayment', { price, ...when })
            : t('nextPaymentSmaller', {
                price: formatUsd(subscription.next.price.amountCents),
                period: subscription.next.period,
                plan: name(subscription.next.planId),
                ...when
              })}
        </p>
      )}
      {subscription.state === SUBSCRIPTION_STATE.PastDue && (
        <p data-testid="past-due" role="status">
          {t('pastDue')}
        </p>
      )}
      {subscription.state === SUBSCRIPTION_STATE.Ending && (
        <p data-testid="ending" role="status">
          {t('ending', when)}
        </p>
      )}
    </div>
  )
}

/**
 * Where the account's plan comes from, when it is no subscription: the Free plan, a plan an admin gave (17.6), or any other plan that something else
 * gave or a trial of 17.4 that runs. None of them has anything to pay at the gateway or to cancel.
 */
function PlanWithoutSubscription({
  plan,
  name,
  given,
  trialUntil,
  buyingOpen,
  choiceOpen
}: {
  plan: string
  name: string
  given: boolean
  /** The day a running trial ends; nothing when none runs. */
  trialUntil: string | null
  buyingOpen: boolean
  /** The plan shrank and something waits for the user's choice (17.9). */
  choiceOpen: boolean
}): JSX.Element {
  const t = useTranslations('Billing.plan')
  return (
    <div className="grid gap-2 text-sm">
      <p data-testid="current-plan" className="text-base font-medium">
        {given
          ? t('given', { plan: name })
          : trialUntil !== null
            ? t('trial', { plan: name, when: trialUntil })
            : plan === 'free'
              ? t('free')
              : t('notSubscription', { plan: name })}
      </p>
      {buyingOpen ? (
        <Link href={SITE_PATH.Plans} className="tap-line w-fit font-medium underline underline-offset-4">
          {t('seePlans')}
        </Link>
      ) : (
        <p className="text-muted-foreground">{t('buyingClosed')}</p>
      )}
      {choiceOpen && (
        <Link
          href={PLAN_CHOICE_PATH}
          data-testid="choose-what-stays"
          className="tap-line w-fit font-medium underline underline-offset-4"
        >
          {t('chooseWhatStays')}
        </Link>
      )}
    </div>
  )
}

/**
 * Billing in the cabinet (task 17.7): the plan and where it comes from, the next payment, the change of the plan, the cancellation in two presses and the
 * way to the customer's page at the gateway, where the card and the invoices are. It works with buying closed, and with no gateway set: a subscription
 * is always seen and cancelled, and nothing is offered to buy while buying is closed.
 */
export function BillingPage({ view, timeZone }: { view: BillingView; timeZone: string }): JSX.Element {
  const t = useTranslations('Billing')
  const landing = useTranslations('Landing.plans')
  const { day } = useZonedTime(timeZone)
  const { subscription, given, trial, plans, buying, plan } = view
  const names = namesOf(plans, landing)
  const when = subscription === null ? null : dayOf(subscription, day)
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <SettingsCard id="plan" title={t('plan.title')} lead={t('plan.lead')}>
        {subscription === null ? (
          <PlanWithoutSubscription
            plan={plan}
            name={names[plan] ?? plan}
            given={given !== null}
            trialUntil={trial.state === 'running' && trial.endsAt !== null ? day(trial.endsAt) : null}
            buyingOpen={buying.open}
            choiceOpen={view.choiceOpen}
          />
        ) : (
          <SubscriptionSummary subscription={subscription} names={names} day={day} />
        )}
      </SettingsCard>
      {subscription !== null && <ChangeOrNot subscription={subscription} view={view} names={names} when={when} />}
      {subscription !== null && subscription.state !== SUBSCRIPTION_STATE.Ending && (
        <CancelCard plan={names[subscription.planId] ?? subscription.planId} when={when} />
      )}
      {subscription !== null && <CustomerPageCard />}
    </div>
  )
}

/** The card of the change, while the subscription is active; a note why there is none while it is ending or a payment is being tried again. */
function ChangeOrNot({
  subscription,
  view,
  names,
  when
}: {
  subscription: Subscription
  view: BillingView
  names: Readonly<Record<string, string>>
  when: string | null
}): JSX.Element {
  const t = useTranslations('Billing.change')
  if (subscription.state !== SUBSCRIPTION_STATE.Active) {
    return (
      <SettingsCard id="change" title={t('title')}>
        <p className="text-sm text-muted-foreground">{t('notNow')}</p>
      </SettingsCard>
    )
  }
  return (
    <ChangePlanCard
      choices={choicesOf(view.plans, subscription, view.buying.open)}
      names={names}
      held={{ planId: subscription.planId, period: subscription.period }}
      when={when}
      waiting={
        subscription.next === null ? null : { ...subscription.next, amountCents: subscription.next.price.amountCents }
      }
    />
  )
}
