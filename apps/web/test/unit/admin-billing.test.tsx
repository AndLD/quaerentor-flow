import type {
  Account,
  AdminBillingEvent,
  AdminPayment,
  AdminSubscription,
  BillingList,
  BillingTotals,
  OwnAccess,
  UserBilling
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import BillingPage from '../../src/app/[locale]/admin/billing/page'
import { ADMIN_PAGES } from '../../src/lib/admin/pages'
import { messages } from '../../src/i18n/messages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      POST: (path: string, init: unknown) => mockPost(path, init),
      GET: (path: string) => mockGet(path)
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/billing',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ADMIN = '00000000-0000-4000-8000-0000000000b1'
const ANN = '00000000-0000-4000-8000-0000000000a1'
const admin = {
  id: ADMIN,
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const access = (permissions: string[]): OwnAccess =>
  ({ roles: [{ id: ADMIN, name: 'keepers' }], permissions, secondFactor: true }) as OwnAccess
const open = (
  user?: string
): Promise<{ params: Promise<{ locale: string }>; searchParams: Promise<{ user?: string }> }> =>
  Promise.resolve({
    params: Promise.resolve({ locale: 'en' }),
    searchParams: Promise.resolve(user === undefined ? {} : { user })
  })
const render = async (user?: string): Promise<void> => {
  renderIn('en', await BillingPage(await open(user)))
}
const SEARCH = 'POST /api/admin/billing/search'
const PAYMENTS = 'POST /api/admin/billing/payments/search'
const DETAILS = `GET /api/admin/users/${ANN}/billing`
const COMPARE = `POST /api/admin/users/${ANN}/subscription-comparison`

const subscription = (id: number, rest: Partial<AdminSubscription> = {}): AdminSubscription => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
  user: { id: ANN, email: 'ann@example.com' },
  gateway: 'creem',
  gatewaySubscriptionId: `sub_${String(id)}`,
  gatewayCustomerId: `cus_${String(id)}`,
  mode: 'test',
  planId: 'plus',
  period: 'month',
  state: 'active',
  price: { amountCents: 300, currency: 'USD' },
  discount: null,
  periodEnd: '2027-02-20T10:00:00.000Z',
  next: null,
  nextPayment: { amountCents: 300, currency: 'USD', at: '2027-02-20T10:00:00.000Z' },
  startedAt: '2027-01-20T10:00:00.000Z',
  endedAt: null,
  endReason: null,
  ...rest
})
const event = (id: string, rest: Partial<AdminBillingEvent> = {}): AdminBillingEvent => ({
  id,
  gateway: 'creem',
  gatewaySubscriptionId: 'sub_1',
  kind: 'paid',
  gatewayKind: 'subscription.paid',
  mode: 'test',
  occurredAt: '2027-01-20T10:00:00.000Z',
  handledAt: '2027-01-20T10:00:01.000Z',
  outcome: 'applied',
  ...rest
})
const payment = (id: number, rest: Partial<AdminPayment> = {}): AdminPayment => ({
  id: `00000000-0000-4000-8000-0000000001${String(id).padStart(2, '0')}`,
  user: { id: ANN, email: 'ann@example.com' },
  gatewaySubscriptionId: 'sub_1',
  planId: 'plus',
  period: 'month',
  reason: 'renewal',
  result: 'paid',
  amount: { amountCents: 300, currency: 'USD' },
  mode: 'live',
  at: '2027-01-20T10:00:00.000Z',
  ...rest
})

const live: BillingList = {
  subscriptions: [subscription(1, { mode: 'live', user: { id: ANN, email: 'live@example.com' } })],
  next: null
}
const totals: BillingTotals = {
  payingUsers: 12,
  monthlyIncome: { amountCents: 123456, currency: 'USD' },
  failedOpen: 3
}

beforeEach(() => {
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.BillingView]))
  mockPost.mockReset()
  mockPost.mockResolvedValue({ data: live, response: { status: 200 } })
  mockGet.mockReset()
  mockGet.mockResolvedValue({ data: totals, response: { status: 200 } })
})

describe('the page Billing of the admin area (task 17.8)', () => {
  it('is in the menu for billing.view and opens for it alone, whatever else the admin holds', async () => {
    expect(ADMIN_PAGES.find(({ path }) => path === '/billing')?.permissions).toEqual([PERMISSION.BillingView])
    mockAccess.mockResolvedValue(access([PERMISSION.BuyingManage, PERMISSION.PlansManage, PERMISSION.UsersView]))

    await expect(BillingPage(await open())).rejects.toThrow('NOT_FOUND')
  })

  it('puts the totals of the live mode at the top, each with what it counts, and says that an invoice and a refund are made at the gateway', async () => {
    await render()

    expect(mockGet).toHaveBeenCalledWith('/admin/billing/totals')
    const card = screen.getByTestId('billing-totals')
    expect(within(screen.getByTestId('total-payingUsers')).getByText('12')).toBeInTheDocument()
    expect(within(screen.getByTestId('total-monthlyIncome')).getByText('$1234.56')).toBeInTheDocument()
    expect(within(screen.getByTestId('total-failedOpen')).getByText('3')).toBeInTheDocument()
    expect(
      screen.getByText('Live payments only: a test payment, a plan an admin gave and a trial count nowhere.')
    ).toBeInTheDocument()
    expect(card).toHaveTextContent('a yearly one by a twelfth, the ending ones left out')
    expect(card).toHaveTextContent('one that is ending included')
    expect(card).toHaveTextContent('that the gateway tries again')
    expect(screen.getByText('An invoice and a refund are made at the gateway, not here.')).toBeInTheDocument()
    expect(document.body.innerHTML).not.toMatch(/creem\.io|dashboard\./)
  })

  it('shows the live subscriptions first, each said in words and marked, with the price held, the next payment with its day and the state', async () => {
    await render()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Billing of the users')
    expect(mockPost).toHaveBeenCalledWith('/admin/billing/search', { body: { mode: 'live' } })
    expect(screen.getByTestId('billing-mode-note')).toHaveTextContent('Live payments: real money')
    expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'true')
    const rows = within(screen.getByRole('table', { name: 'Subscriptions, Live' })).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(rows[1]).toHaveTextContent('live@example.com')
    expect(rows[1]).toHaveTextContent('plus · month · $3')
    expect(rows[1]).toHaveTextContent('Active')
    expect(rows[1]).toHaveTextContent('$3Feb 20, 2027')
    expect(rows[1]).toHaveTextContent('sub_1')
    expect(rows[1]?.querySelector('[data-mode="live"]')).not.toBeNull()
  })

  it('shows a smaller plan that waits with its price, an ending plan with its end, and why a plan ended', async () => {
    mockPost.mockResolvedValue({
      data: {
        subscriptions: [
          subscription(1, {
            planId: 'pro',
            price: { amountCents: 700, currency: 'USD' },
            next: { planId: 'plus', period: 'month', price: { amountCents: 300, currency: 'USD' } },
            nextPayment: { amountCents: 300, currency: 'USD', at: '2027-02-20T10:00:00.000Z' }
          }),
          subscription(2, { state: 'ending', nextPayment: null }),
          subscription(3, { state: 'ended', endReason: 'refund', nextPayment: null }),
          subscription(4, { state: 'pastDue', nextPayment: null })
        ],
        next: null
      },
      response: { status: 200 }
    })
    await render()

    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('plus · month · $3')
    expect(rows[2]).toHaveTextContent('Cancelled, runs to the end of the period')
    expect(rows[2]).toHaveTextContent('Ends Feb 20, 2027')
    expect(rows[3]).toHaveTextContent('Refunded')
    expect(rows[4]).toHaveTextContent('Renewal failed, tried again')
  })

  it('moves to the test ones apart, says that they are test, and asks for them by mode', async () => {
    const asked = stubApi({ [SEARCH]: () => json({ subscriptions: [subscription(2)], next: null }) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Test' }))

    expect(await screen.findByRole('table', { name: 'Subscriptions, Test' })).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ mode: 'test' })
    expect(screen.getByTestId('billing-mode-note')).toHaveTextContent('with no real money')
    expect(screen.getByRole('button', { name: 'Test' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('[data-mode="test"]')).not.toBeNull()
    expect(document.querySelector('[data-mode="live"]')).toBeNull()
  })

  it('filters by a state, a period, a plan and a user, of the mode that is shown, and refuses a user that is too short', async () => {
    const asked = stubApi({ [SEARCH]: () => json({ subscriptions: [], next: null }) })
    await render()

    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'pastDue' } })
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'year' } })
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'pro' } })
    fireEvent.change(screen.getByLabelText('User'), { target: { value: 'an' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByText(/Write the user’s id, or at least 3 letters/)).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.change(screen.getByLabelText('User'), { target: { value: 'ann@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    await waitFor(() => {
      expect(screen.getByText('No subscription matches.')).toBeInTheDocument()
    })
    expect(asked[0]?.body).toEqual({ mode: 'live', state: 'pastDue', period: 'year', plan: 'pro', user: 'ann@' })
  })

  it('shows older ones of the same search after the first page, and says when that fails', async () => {
    const next = { startedAt: '2027-01-20T10:00:00.000Z', id: subscription(1).id }
    mockPost.mockResolvedValue({ data: { ...live, next }, response: { status: 200 } })
    const answers = [
      json({ subscriptions: [subscription(3, { mode: 'live' })], next: null }),
      refusal('permission_missing', 403)
    ]
    const asked = stubApi({ [SEARCH]: () => answers.shift() ?? json({}) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Show older' }))

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3)
    })
    expect(asked[0]?.body).toEqual({ mode: 'live', after: next })
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('opens one user’s billing: the live and the test ones apart, each event with what became of it, and no card', async () => {
    const billing: UserBilling = {
      user: { id: ANN, email: 'live@example.com' },
      plan: 'plus',
      subscriptions: [
        subscription(1, { mode: 'live' }),
        subscription(2, { state: 'ended', endReason: 'refund', endedAt: '2027-02-01T10:00:00.000Z', nextPayment: null })
      ],
      events: [
        event('evt_1', { kind: 'refunded', gatewayKind: 'refund.created', mode: 'test', outcome: 'applied' }),
        event('evt_2', { kind: 'paymentFailed', mode: 'live', outcome: 'older', gatewayKind: 'subscription.past_due' }),
        event('evt_3', { kind: 'paid', mode: 'live', handledAt: null, outcome: null })
      ]
    }
    const asked = stubApi({ [DETAILS]: () => json(billing) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    const card = await screen.findByTestId('billing-user')
    expect(asked[0]?.path).toBe(`/api/admin/users/${ANN}/billing`)
    const liveSection = within(card).getByTestId('billing-live')
    const testSection = within(card).getByTestId('billing-test')
    expect(liveSection).toHaveTextContent('Payment failed')
    expect(liveSection).toHaveTextContent('Older than what is known, left out')
    expect(liveSection).toHaveTextContent('Waits for the job')
    expect(liveSection).not.toHaveTextContent('Refunded')
    expect(testSection).toHaveTextContent('Refunded')
    expect(testSection).toHaveTextContent('refund.created')
    expect(testSection).toHaveTextContent('Ended')
    expect(card.textContent.toLowerCase()).not.toMatch(/card number|secret|whsec/)
    expect(screen.getByText(/Plan held now: plus/)).toBeInTheDocument()
  })

  it('shows the discount a subscription runs under beside its price, in words for each kind, and nothing for one with none', async () => {
    mockPost.mockResolvedValue({
      data: {
        subscriptions: [
          subscription(1, { discount: { code: 'SPRING', kind: 'percent', value: 20, paymentsLeft: 2 } }),
          subscription(2, { discount: { code: 'TWO', kind: 'amount', value: 150, paymentsLeft: null } }),
          subscription(3, { discount: { code: 'FREE', kind: 'free_months', value: 1, paymentsLeft: 1 } }),
          subscription(4)
        ],
        next: null
      },
      response: { status: 200 }
    })
    await render()

    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('Discount SPRING: 20% off · for 2 more payments')
    expect(rows[2]).toHaveTextContent('Discount TWO: $1.50 off')
    expect(rows[2]).not.toHaveTextContent('more payment')
    expect(rows[3]).toHaveTextContent('Discount FREE: 1 month free · for 1 more payment')
    expect(within(rows[4] as HTMLElement).queryByTestId('discount')).not.toBeInTheDocument()
  })

  it('names an account with no email as erased in its billing, and says nothing happened to an event handled with no outcome', async () => {
    const billing: UserBilling = {
      user: { id: ANN, email: null },
      plan: 'free',
      subscriptions: [],
      events: [event('evt_9', { outcome: null })]
    }
    stubApi({ [DETAILS]: () => json(billing) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Open' }))

    const card = await screen.findByTestId('billing-user')
    expect(within(screen.getByRole('region', { name: 'Erased account' })).getByTestId('billing-user')).toBe(card)
    expect(within(card).getByTestId('billing-live')).toHaveTextContent('No subscription in this mode.')
    expect(within(card).getByTestId('billing-test')).toHaveTextContent('Nothing to act on')
  })

  describe('the comparison with the gateway (task 17.12)', () => {
    const billing: UserBilling = {
      user: { id: ANN, email: 'live@example.com' },
      plan: 'plus',
      subscriptions: [],
      events: []
    }
    const REPORT = { checked: 3, repaired: 1, serviceOnly: 0, gatewayOnly: 2, unreached: 4 }

    it('starts from the details of a user for an admin who holds buying.manage, shows the numbers and reads the billing again', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.BillingView, PERMISSION.BuyingManage]))
      const asked = stubApi({ [DETAILS]: () => json(billing), [COMPARE]: () => json(REPORT) })
      await render()
      fireEvent.click(screen.getByRole('button', { name: 'Open' }))
      expect(await screen.findByText('Compare with the gateway')).toBeInTheDocument()
      expect(screen.queryByTestId('comparison-report')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Compare now' }))

      expect(await screen.findByTestId('comparison-report')).toHaveTextContent(
        'Read: 3 · brought to the gateway’s state: 1 · known to the service only: 0 · known to the gateway only: 2 · not answered: 4'
      )
      expect(asked.map(({ path }) => path)).toEqual([
        `/api/admin/users/${ANN}/billing`,
        `/api/admin/users/${ANN}/subscription-comparison`,
        `/api/admin/users/${ANN}/billing`
      ])
    })

    it('says so when the comparison is refused, with no numbers', async () => {
      mockAccess.mockResolvedValue(access([PERMISSION.BillingView, PERMISSION.BuyingManage]))
      stubApi({ [DETAILS]: () => json(billing), [COMPARE]: () => refusal('internal', 503) })
      await render()
      fireEvent.click(screen.getByRole('button', { name: 'Open' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Compare now' }))

      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(screen.queryByTestId('comparison-report')).not.toBeInTheDocument()
    })

    it('is not on the page for an admin who reads billing and may not change buying', async () => {
      stubApi({ [DETAILS]: () => json(billing) })
      await render()
      fireEvent.click(screen.getByRole('button', { name: 'Open' }))

      expect(await screen.findByTestId('billing-user')).toBeInTheDocument()
      expect(screen.queryByText('Compare with the gateway')).not.toBeInTheDocument()
    })
  })

  it('gives no way to open an erased account, which the list says is erased', async () => {
    mockPost.mockResolvedValue({
      data: { subscriptions: [subscription(4, { user: null })], next: null },
      response: { status: 200 }
    })
    await render()

    expect(screen.getByText('Erased account')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
  })

  it('is opened from a user’s page to their rows, with the way back, and takes a user that is no id for none', async () => {
    await render(ANN)

    expect(mockPost).toHaveBeenCalledWith('/admin/billing/search', { body: { mode: 'live', user: ANN } })
    expect(screen.getByLabelText('User')).toHaveValue(ANN)
    expect(screen.getByRole('link', { name: 'Back to the user' })).toHaveAttribute('href', `/en/admin/users/${ANN}`)
  })

  it('ignores a user in the address that is not an id', async () => {
    await render('%%% nonsense')

    expect(mockPost).toHaveBeenCalledWith('/admin/billing/search', { body: { mode: 'live' } })
    expect(screen.queryByRole('link', { name: 'Back to the user' })).not.toBeInTheDocument()
  })
})

describe('the list of the payments (task 17.8)', () => {
  const listed = {
    payments: [
      payment(1, { reason: 'first' }),
      payment(2, { result: 'failed', reason: null, amount: null }),
      payment(3, { result: 'refunded', reason: null, at: '2027-01-21T10:00:00.000Z' }),
      payment(4, {
        reason: 'difference',
        user: null,
        planId: null,
        period: null,
        amount: { amountCents: 123, currency: 'USD' }
      })
    ],
    next: null
  }

  it('shows what the gateway says it charged, says when it does not know, and what each was for and how it came out', async () => {
    const asked = stubApi({ [PAYMENTS]: () => json(listed) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Payments' }))

    const table = await screen.findByRole('table', { name: 'Payments, Live' })
    const rows = within(table).getAllByRole('row')
    expect(asked[0]?.body).toEqual({ mode: 'live' })
    expect(rows).toHaveLength(5)
    expect(rows[1]).toHaveTextContent('First payment')
    expect(rows[1]).toHaveTextContent('Paid')
    expect(rows[1]).toHaveTextContent('$3')
    expect(rows[2]).toHaveTextContent('Failed')
    expect(rows[2]).toHaveTextContent('Not known')
    expect(rows[3]).toHaveTextContent('Refunded')
    expect(rows[4]).toHaveTextContent('Difference of a bigger plan')
    expect(rows[4]).toHaveTextContent('$1.23')
    expect(rows[4]).toHaveTextContent('Erased account')
    expect(rows[1]?.querySelector('[data-mode="live"]')).not.toBeNull()
    expect(screen.getByText(/The amount is what the gateway says it charged/)).toBeInTheDocument()
  })

  it('filters by result, the days from and to and a user, of the mode shown, and moves to the test ones apart', async () => {
    const asked = stubApi({ [PAYMENTS]: () => json({ payments: [], next: null }) })
    await render()
    fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
    await screen.findByText('No payment matches.')

    fireEvent.change(screen.getByLabelText('Result'), { target: { value: 'failed' } })
    fireEvent.change(screen.getByLabelText('From day'), { target: { value: '2027-01-01' } })
    fireEvent.change(screen.getByLabelText('To day'), { target: { value: '2027-01-31' } })
    fireEvent.change(screen.getByLabelText('User'), { target: { value: ANN } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))

    await waitFor(() => {
      expect(asked).toHaveLength(3)
    })
    expect(asked[1]?.body).toEqual({ mode: 'live', result: 'failed', from: '2027-01-01', to: '2027-01-31', user: ANN })
    expect(asked[2]?.body).toMatchObject({ mode: 'test', result: 'failed' })
    expect(screen.getByTestId('billing-mode-note')).toHaveTextContent('with no real money')
  })

  it('refuses a user that is too short in the list of the payments, as in the list of the subscriptions, and asks for nothing', async () => {
    const asked = stubApi({ [PAYMENTS]: () => json({ payments: [], next: null }) })
    await render()
    fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
    await screen.findByText('No payment matches.')

    fireEvent.change(screen.getByLabelText('User'), { target: { value: 'an' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    expect(await screen.findByText(/Write the user’s id, or at least 3 letters/)).toBeInTheDocument()
    expect(asked).toHaveLength(1)
  })

  it('shows older ones of the same search, and starts with the user the page was opened for', async () => {
    const next = { at: '2027-01-20T10:00:00.000Z', id: payment(1).id }
    const answers = [json({ payments: [payment(1)], next }), json({ payments: [payment(5)], next: null })]
    const asked = stubApi({ [PAYMENTS]: () => answers.shift() ?? json({}) })
    await render(ANN)
    fireEvent.click(screen.getByRole('button', { name: 'Payments' }))
    await screen.findByRole('table', { name: 'Payments, Live' })

    fireEvent.click(screen.getByRole('button', { name: 'Show older' }))

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3)
    })
    expect(asked[0]?.body).toEqual({ mode: 'live', user: ANN })
    expect(asked[1]?.body).toEqual({ mode: 'live', user: ANN, after: next })
  })

  it('says when the list cannot be read', async () => {
    stubApi({ [PAYMENTS]: () => refusal('permission_missing', 403) })
    await render()

    fireEvent.click(screen.getByRole('button', { name: 'Payments' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('the words of the page (task 17.8)', () => {
  it('are the same in every language as in English', () => {
    const shape = (value: unknown): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, each]) => shape(each).map((path) => `${key}.${path}`))
        : ['']
    for (const locale of ['uk', 'ru', 'fr', 'de', 'pl'] as const) {
      expect(shape(messages[locale].AdminBilling)).toEqual(shape(messages.en.AdminBilling))
    }
  })

  it('leave the page without an address of the gateway’s account, in any language', () => {
    for (const locale of ['en', 'uk', 'ru', 'fr', 'de', 'pl'] as const) {
      expect(JSON.stringify(messages[locale].AdminBilling)).not.toMatch(/https?:|creem/i)
    }
  })
})
