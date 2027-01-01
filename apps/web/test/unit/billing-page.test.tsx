import { API_ERROR_CODE, UNPAID_REGIONS, type Account, type Plans, type Subscription } from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import BillingRoute from '../../src/app/[locale]/app/settings/billing/page'
import { browser } from '../../src/components/plans/checkout-button'
import { choiceKey, choicesOf } from '../../src/lib/billing/change-terms'
import { type Asked, json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const refresh = jest.fn()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => ({ value: 'secret' }) }) }))
jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('en') }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/settings/billing',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh, prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ANN: Account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: 'Ann',
  avatarUrl: null,
  language: 'en',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}

const LIMITS = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}
const usd = (amountCents: number): { amountCents: number; currency: 'USD' } => ({ amountCents, currency: 'USD' })
const PLANS: Plans = {
  plans: [
    { id: 'free', name: 'Free', limits: LIMITS, prices: { month: null, year: null } },
    { id: 'plus', name: 'Plus', limits: LIMITS, prices: { month: usd(300), year: usd(1800) } },
    { id: 'pro', name: 'Pro', limits: LIMITS, prices: { month: usd(700), year: usd(4200) } },
    { id: 'custom', name: 'Contact sales', limits: LIMITS, prices: { month: null, year: null } }
  ]
}
const ACTIVE: Subscription = {
  planId: 'plus',
  period: 'month',
  state: 'active',
  mode: 'live',
  price: usd(300),
  periodEnd: '2027-02-10T12:00:00.000Z',
  next: null
}
let listed: Plans = PLANS
const OPEN = { open: true, unpaidRegions: [...UNPAID_REGIONS] }
const CLOSED = { open: false, unpaidRegions: [...UNPAID_REGIONS] }

/** The API the page reads, and the calls of the buttons. */
function api(
  subscription: Subscription | null,
  buying = OPEN,
  plan = subscription?.planId ?? 'free',
  calls: Record<string, () => Response> = {},
  given: { planId: string } | null = null,
  trial: { state: string; days: number; endsAt: string | null } = { state: 'closed', days: 7, endsAt: null },
  choiceOpen = false
): Asked[] {
  return stubApi({
    'GET /api/plans': () => json(listed),
    'GET /api/billing/trial': () => json(trial),
    'GET /api/billing/plan-choice': () =>
      json({
        open: choiceOpen,
        chosen: false,
        shrunkAt: null,
        limits: { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 },
        bots: []
      }),
    'GET /api/billing/buying': () => json(buying),
    'GET /api/billing/subscription': () => json({ subscription, given }),
    'GET /api/account/limits': () => json({ plan, limits: LIMITS, botsUsed: 0, runsUsed: 0, runsLeft: 2 }),
    ...calls
  })
}

const open = async (locale: 'en' | 'uk' = 'en'): Promise<void> => {
  renderIn(locale, await BillingRoute({ params: Promise.resolve({ locale }) }))
}

beforeEach(() => {
  listed = PLANS
  mockSession.mockResolvedValue(ANN)
  refresh.mockClear()
})

describe('the plans a subscription may be changed to (task 17.7)', () => {
  it('offers every paid plan and period but the held one, a bigger one only while buying is open, and never the plan Contact sales', () => {
    const open = choicesOf(PLANS, ACTIVE, true).map((choice) => `${choiceKey(choice)}:${String(choice.bigger)}`)
    const closed = choicesOf(PLANS, ACTIVE, false).map(choiceKey)

    expect(open).toEqual(['plus/year:true', 'pro/month:true', 'pro/year:true'])
    expect(closed).toEqual([])
    const yearly = { ...ACTIVE, planId: 'pro', period: 'year' as const, price: usd(4200) }
    expect(choicesOf(PLANS, yearly, false).map((choice) => `${choiceKey(choice)}:${String(choice.bigger)}`)).toEqual([
      'plus/month:false',
      'plus/year:false',
      'pro/month:false'
    ])
  })

  it('sizes a plan that an admin hid since by the price it pays', () => {
    const hidden = { ...ACTIVE, planId: 'gold', price: usd(500) }

    expect(choicesOf(PLANS, hidden, true).map((choice) => `${choiceKey(choice)}:${String(choice.bigger)}`)).toEqual([
      'plus/month:false',
      'plus/year:false',
      'pro/month:true',
      'pro/year:true'
    ])
    const hiddenYearly = { ...hidden, period: 'year' as const, price: usd(6000) }
    const yearlyChoices = choicesOf(PLANS, hiddenYearly, true)
    expect(yearlyChoices.find((choice) => choiceKey(choice) === 'pro/month')?.bigger).toBe(true)
  })
})

describe('the billing page of the cabinet (task 17.7)', () => {
  it('shows the plan, its price and the next payment, in the person’s time zone', async () => {
    api(ACTIVE)
    await open()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Plan and payments')
    expect(screen.getByTestId('current-plan')).toHaveTextContent('Plus: $3 a month')
    expect(screen.getByTestId('next-payment')).toHaveTextContent(
      'Next payment: $3, at the end of the paid period (Feb 10, 2027).'
    )
  })

  it('is written in Ukrainian too', async () => {
    api(ACTIVE)
    await open('uk')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('План і платежі')
    expect(screen.getByTestId('current-plan')).toHaveTextContent('$3 на місяць')
  })

  it('says that a subscription of the test mode takes no real money, and gives no date the gateway did not tell', async () => {
    api({ ...ACTIVE, mode: 'test', periodEnd: null })
    await open()

    expect(screen.getByText('This is a test subscription: no real money is taken.')).toBeInTheDocument()
    expect(screen.getByTestId('next-payment')).toHaveTextContent('Next payment: $3, at the end of the paid period.')
  })

  it('tells a smaller plan that waits as the next payment, with its price, and may take it back', async () => {
    const asked = api(
      { ...ACTIVE, planId: 'pro', price: usd(700), next: { planId: 'plus', period: 'month', price: usd(300) } },
      OPEN,
      'pro',
      {
        'PUT /api/billing/subscription': () => json({ subscription: ACTIVE, given: null })
      }
    )
    await open()

    expect(screen.getByTestId('next-payment')).toHaveTextContent('your plan changes to Plus at $3 a month')
    expect(screen.getByTestId('waiting-change')).toHaveTextContent(
      'Your plan stays to the end of the paid period (Feb 10, 2027); then it becomes Plus at $3 a month.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Take the change back' }))

    await waitFor(() => {
      expect(refresh).toHaveBeenCalled()
    })
    expect(asked.find(({ method }) => method === 'PUT')?.body).toEqual({ planId: 'pro', period: 'month' })
  })

  it('says, before the press, what a bigger plan charges now and what from the next period, and changes at the press', async () => {
    const asked = api(ACTIVE, OPEN, 'plus', {
      'PUT /api/billing/subscription': () => json({ subscription: ACTIVE, given: null })
    })
    await open()
    const submit = screen.getByRole('button', { name: 'Change my plan' })
    expect(submit).toBeDisabled()
    expect(screen.queryByTestId('change-terms')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Pro: $7 a month' }))

    expect(screen.getByTestId('change-terms')).toHaveTextContent(
      'It begins at once. Now the payment gateway charges the difference for the days left of the paid period, never more than $7. Then $7 a month at each payment, from the end of the paid period (Feb 10, 2027).'
    )
    expect(asked.filter(({ method }) => method === 'PUT')).toEqual([])
    fireEvent.click(submit)

    await waitFor(() => {
      expect(refresh).toHaveBeenCalled()
    })
    expect(asked.find(({ method }) => method === 'PUT')?.body).toEqual({ planId: 'pro', period: 'month' })
  })

  it('says, before the press, that a smaller plan charges nothing now and waits for the end of the paid period', async () => {
    api({ ...ACTIVE, planId: 'pro', price: usd(700) })
    await open()

    fireEvent.click(screen.getByRole('radio', { name: 'Plus: $3 a month' }))

    expect(screen.getByTestId('change-terms')).toHaveTextContent(
      'Nothing is charged now. Your Pro plan stays to the end of the paid period (Feb 10, 2027); after that it is $3 a month. Until then you can take the change back.'
    )
  })

  it('offers no bigger plan while buying is closed, but the smaller ones and the cancellation stay', async () => {
    api({ ...ACTIVE, planId: 'pro', price: usd(700) }, CLOSED)
    await open()

    expect(screen.getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual([
      'Plus: $3 a month',
      'Plus: $18 a year'
    ])
    expect(screen.getByRole('button', { name: 'Cancel my plan' })).toBeInTheDocument()
  })

  it('says a refusal of the change, and changes nothing on the page', async () => {
    api(ACTIVE, OPEN, 'plus', { 'PUT /api/billing/subscription': () => refusal(API_ERROR_CODE.GatewayRefused, 502) })
    await open()

    fireEvent.click(screen.getByRole('radio', { name: 'Pro: $7 a month' }))
    fireEvent.click(screen.getByRole('button', { name: 'Change my plan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The payment gateway did not answer or refused; nothing was changed.'
    )
    expect(refresh).not.toHaveBeenCalled()
  })

  it('cancels in two presses, the first naming the day the plan ends and doing nothing', async () => {
    const asked = api(ACTIVE, OPEN, 'plus', {
      'DELETE /api/billing/subscription': () => json({ subscription: { ...ACTIVE, state: 'ending' }, given: null })
    })
    await open()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))

    expect(screen.getByTestId('cancel-question')).toHaveTextContent(
      'Cancel your Plus plan? It ends at the end of the paid period (Feb 10, 2027): until then everything works as now, then the account is on the Free plan. Nothing more is charged.'
    )
    expect(asked.filter(({ method }) => method === 'DELETE')).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Keep my plan' }))
    expect(screen.queryByTestId('cancel-question')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the plan' }))

    await waitFor(() => {
      expect(refresh).toHaveBeenCalled()
    })
    expect(asked.filter(({ method }) => method === 'DELETE')).toHaveLength(1)
  })

  it('says a refusal of the cancellation and keeps the question', async () => {
    api(ACTIVE, OPEN, 'plus', { 'DELETE /api/billing/subscription': () => refusal(API_ERROR_CODE.GatewayRefused, 502) })
    await open()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the plan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed')
    expect(screen.getByTestId('cancel-question')).toBeInTheDocument()
  })

  it('shows a cancelled plan with the day it ends, with no cancellation and no change to offer, and the gateway’s page still open', async () => {
    api({ ...ACTIVE, state: 'ending' })
    await open()

    expect(screen.getByTestId('ending')).toHaveTextContent(
      'You cancelled this plan. It stays to the end of the paid period (Feb 10, 2027)'
    )
    expect(screen.queryByRole('button', { name: 'Cancel my plan' })).not.toBeInTheDocument()
    expect(
      screen.getByText('The plan cannot be changed while it is ending or while a payment is being tried again.')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open the gateway’s page' })).toBeInTheDocument()
  })

  it('says that a failed payment is tried again and the plan is kept, and still lets the plan be cancelled', async () => {
    api({ ...ACTIVE, state: 'pastDue' })
    await open()

    expect(screen.getByTestId('past-due')).toHaveTextContent('Your last payment did not go through.')
    expect(screen.queryByTestId('next-payment')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel my plan' })).toBeInTheDocument()
  })

  it('opens the customer’s page at the gateway for the card and the invoices, asking its address at the press', async () => {
    const goTo = jest.spyOn(browser, 'goTo').mockImplementation(() => undefined)
    const asked = api(ACTIVE, OPEN, 'plus', {
      'POST /api/billing/customer-page': () => json({ url: 'https://pay.test/customer/1' })
    })
    await open()
    expect(asked.filter(({ method }) => method === 'POST')).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Open the gateway’s page' }))

    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('https://pay.test/customer/1')
    })
  })

  it('says a refusal to open the customer’s page', async () => {
    api(ACTIVE, OPEN, 'plus', { 'POST /api/billing/customer-page': () => refusal(API_ERROR_CODE.GatewayRefused, 502) })
    await open()

    fireEvent.click(screen.getByRole('button', { name: 'Open the gateway’s page' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed')
  })

  it.each([
    [OPEN, 'free', 'You are on the Free plan. It needs no payment.', true],
    [CLOSED, 'free', 'You are on the Free plan. It needs no payment.', false],
    [
      CLOSED,
      'plus',
      'Your Plus plan does not come from a subscription, so there is nothing to pay or to cancel here.',
      false
    ]
  ] as const)(
    'with no subscription (%#) says where the plan is from, offers to see the plans only while buying is open, and has nothing to change, cancel or open',
    async (buying, plan, words, offered) => {
      api(null, buying, plan)
      await open()

      expect(screen.getByTestId('current-plan')).toHaveTextContent(words)
      expect(screen.queryByRole('link', { name: 'See the plans' }) !== null).toBe(offered)
      if (!offered) expect(screen.getByText('Payments are not open for your account yet.')).toBeInTheDocument()
      expect(screen.getAllByRole('region').map((card) => within(card).getByRole('heading').textContent)).toEqual([
        'Your plan'
      ])
    }
  )

  it('says that a plan an admin gave is no subscription, with nothing to pay or cancel, and keeps a subscription beside it apart', async () => {
    api(null, CLOSED, 'pro', {}, { planId: 'pro' })
    await open()

    expect(screen.getByTestId('current-plan')).toHaveTextContent(
      'An admin gave you the Pro plan. It is no subscription'
    )
    expect(screen.queryByRole('button', { name: 'Cancel my plan' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open the gateway’s page' })).not.toBeInTheDocument()
  })

  it('names a plan that is not built in by the name an admin gave it, and by its id when an admin hid it since', async () => {
    listed = {
      plans: [
        ...PLANS.plans,
        { id: 'gold', name: 'Gold', limits: LIMITS, prices: { month: usd(5000), year: usd(50000) } }
      ]
    }
    api({ ...ACTIVE, planId: 'gold', price: usd(5000) })
    await open()
    expect(screen.getByTestId('current-plan')).toHaveTextContent('Gold: $50 a month')
    expect(screen.getByRole('radio', { name: 'Plus: $3 a month' })).toBeInTheDocument()
  })

  it('names a plan by its id when the list of plans lacks it, for the subscription, the waiting plan and the plan given', async () => {
    api({ ...ACTIVE, planId: 'lost', next: { planId: 'gone', period: 'month', price: usd(100) } })
    await open()
    expect(screen.getByTestId('current-plan')).toHaveTextContent('lost: $3 a month')
    expect(screen.getByTestId('next-payment')).toHaveTextContent('changes to gone')
    expect(screen.getByTestId('waiting-change')).toHaveTextContent('then it becomes gone')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))
    expect(screen.getByTestId('cancel-question')).toHaveTextContent('Cancel your lost plan?')
  })

  it('says that a trial that runs is no subscription, with the day it ends, and says nothing of one that is not running', async () => {
    api(null, OPEN, 'pro', {}, null, { state: 'running', days: 7, endsAt: '2027-01-20T12:00:00.000Z' })
    await open()
    expect(screen.getByTestId('current-plan')).toHaveTextContent(
      'Your Pro plan is a trial that runs until Jan 20, 2027. It is no subscription'
    )
    expect(screen.queryByRole('button', { name: 'Cancel my plan' })).not.toBeInTheDocument()

    cleanup()
    api(null, OPEN, 'free', {}, null, { state: 'available', days: 7, endsAt: null })
    await open()
    expect(screen.getByTestId('current-plan')).toHaveTextContent('You are on the Free plan.')
  })

  it('says a plan that is given and not in the list by its id', async () => {
    api(null, CLOSED, 'lost', {}, { planId: 'lost' })
    await open()
    expect(screen.getByTestId('current-plan')).toHaveTextContent('An admin gave you the lost plan.')
  })

  it('asks the cancellation without a day when the gateway told none', async () => {
    api({ ...ACTIVE, periodEnd: null })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))
    expect(screen.getByTestId('cancel-question')).toHaveTextContent('It ends at the end of the paid period: until then')
  })

  it('has no plan to change to when none is smaller and buying is closed, and changes nothing by a form sent with none chosen', async () => {
    const asked = api(ACTIVE, CLOSED)
    await open()
    expect(screen.getByText('There is no other plan to change to.')).toBeInTheDocument()

    cleanup()
    api(ACTIVE, OPEN)
    await open()
    fireEvent.submit(screen.getByRole('button', { name: 'Change my plan' }).closest('form') as HTMLFormElement)
    expect(asked.filter(({ method }) => method === 'PUT')).toEqual([])
  })

  it('sends a visitor with no session to the sign-in page', async () => {
    mockSession.mockResolvedValue(null)

    await expect(BillingRoute({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow(
      'REDIRECT /en/sign-in?next=%2Fapp'
    )
  })

  it('leads a plan that shrank to the page where the user chooses what stays active, and shows no such link when nothing waits (17.9)', async () => {
    api(null, OPEN, 'free', {}, null, undefined, true)
    await open()

    expect(screen.getByTestId('choose-what-stays')).toHaveAttribute('href', '/en/app/settings/plan-choice')
    expect(screen.getByTestId('choose-what-stays')).toHaveTextContent(
      'Your plan became smaller: choose what stays active'
    )
  })

  it('shows no link to the choice for an account whose plan did not shrink (17.9)', async () => {
    api(null)
    await open()

    expect(screen.queryByTestId('choose-what-stays')).not.toBeInTheDocument()
  })
})
