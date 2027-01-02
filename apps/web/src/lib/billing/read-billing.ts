import type { BuyingStatus, MySubscription, MyTrial, Plans } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'
import { readPlans } from '@/lib/plans/read-plans'

/** What the billing page of the cabinet shows (task 17.7): where the plan comes from, the plans to choose from, and whether buying is open. */
export interface BillingView {
  readonly subscription: MySubscription['subscription']
  /** The plan an admin gave, in force: no subscription, with nothing to pay or to cancel. */
  readonly given: MySubscription['given']
  /** The trial of the user (17.4): a running one is a plan that is no subscription either. */
  readonly trial: MyTrial
  readonly plans: Plans
  readonly buying: BuyingStatus
  /** Whether a smaller plan left something paused or waiting for the user's choice (17.9): the page then leads to where they choose. */
  readonly choiceOpen: boolean
  /** The id of the plan the account has now, whatever it comes from. */
  readonly plan: string
}

/**
 * The billing page's reads, asked of the API on the server with the visitor's cookie at every request. An API that does not answer throws, for
 * the error page: a page of money must never say what it does not know.
 */
export async function readBilling(): Promise<BillingView> {
  const api = await createServerApi()
  const [mine, buying, usage, trial, choice, plans] = await Promise.all([
    api.GET('/billing/subscription'),
    api.GET('/billing/buying'),
    api.GET('/account/limits'),
    api.GET('/billing/trial'),
    api.GET('/billing/plan-choice'),
    readPlans()
  ])
  const { subscription, given } = await answerOf(mine, 'the subscription')
  return {
    subscription,
    given,
    trial: await answerOf(trial, 'the trial'),
    plans,
    buying: await answerOf(buying, 'whether buying is open'),
    choiceOpen: (await answerOf(choice, 'what stays active')).open,
    plan: (await answerOf(usage, 'the limits')).plan
  }
}
