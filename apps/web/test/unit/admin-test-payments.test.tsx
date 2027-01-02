import {
  type Account,
  type AdminTestPayments,
  API_ERROR_CODE,
  type OwnAccess,
  PERMISSION,
  TEST_CARDS,
  TEST_EVENT
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import TestPaymentsPage from '../../src/app/[locale]/admin/test-payments/page'
import { browser, TestPaymentsPanel } from '../../src/components/admin/test-payments-panel'
import { browser as customerPageBrowser } from '../../src/components/plans/checkout-button'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockRead = jest.fn<Promise<AdminTestPayments>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readTestPayments: (): Promise<AdminTestPayments> => mockRead()
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/test-payments',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ZONE = 'Europe/Kyiv'
const ADMIN = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: ZONE } as Account

const NOTHING_YET: AdminTestPayments = {
  store: true,
  plan: 'free',
  planAfterTest: 'free',
  lowerAfterTest: [],
  offers: [
    {
      planId: 'plus',
      period: 'month',
      offer: null,
      amountCents: 300,
      currency: 'USD',
      trialDays: 0,
      lowerLimits: []
    },
    { planId: 'pro', period: 'year', offer: null, amountCents: 4200, currency: 'USD', trialDays: 0, lowerLimits: [] },
    {
      planId: 'pro',
      period: 'month',
      offer: 'dailyAfterTrial',
      amountCents: 100,
      currency: 'USD',
      trialDays: 1,
      lowerLimits: ['bots']
    }
  ],
  subscription: null,
  trialEndsAt: null,
  events: []
}

const HOLDING: AdminTestPayments = {
  ...NOTHING_YET,
  plan: 'pro',
  lowerAfterTest: ['bots', 'topicsPerBot'],
  subscription: {
    planId: 'pro',
    period: 'month',
    state: 'active',
    mode: 'test',
    price: { amountCents: 200, currency: 'USD' },
    periodEnd: '2027-02-19T12:00:00.000Z',
    next: { planId: 'plus', period: 'month', price: { amountCents: 300, currency: 'USD' } },
    testOffer: 'daily'
  },
  events: [
    {
      id: 'made-here-1',
      gatewayKind: 'subscription.past_due',
      kind: 'paymentFailed',
      occurredAt: '2027-01-19T12:00:00.000Z',
      receivedAt: '2027-01-19T12:00:00.000Z',
      outcome: 'applied',
      madeHere: true,
      payload: { eventType: 'subscription.past_due', object: { customer: { email: '[hidden]' } } }
    },
    {
      id: 'evt_2',
      gatewayKind: 'checkout.completed',
      kind: 'paid',
      occurredAt: '2027-01-19T11:00:00.000Z',
      receivedAt: '2027-01-19T11:00:00.000Z',
      outcome: null,
      madeHere: false,
      payload: {}
    }
  ]
}

describe('the page of test payments (task 17.15)', () => {
  it('is in the sidebar for billing.test and for no other permission', () => {
    const page = adminPageAt('/test-payments')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.BillingTest])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.BuyingManage, PERMISSION.PlansManage])).toBe(false)
  })

  it('marks the test mode with the test cards, offers each plan and daily product with what it holds back, and sends the admin to the store', async () => {
    const asked = stubApi({
      'POST /api/admin/billing/test/checkout': () => json({ url: 'https://creem.io/test/checkout/x' })
    })
    const goTo = jest.spyOn(browser, 'goTo').mockImplementation(() => undefined)
    renderIn('en', <TestPaymentsPanel initial={NOTHING_YET} timeZone={ZONE} returned={false} />)

    expect(screen.getByTestId('test-mode')).toHaveTextContent('no real money')
    expect(screen.getByTestId('test-mode')).toHaveTextContent(TEST_CARDS.succeeds)
    expect(screen.getByText('$1 a day, after a trial of 1 day')).toBeInTheDocument()
    expect(screen.getByText('Lower than your plan now: Bots')).toBeInTheDocument()
    expect(screen.getByTestId('test-plan-now')).toHaveTextContent('Your plan now: Free')
    expect(screen.queryByRole('button', { name: 'End the test now' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: ' HALF ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buy: Pro, yearly' }))

    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('https://creem.io/test/checkout/x')
    })
    expect(asked[0]?.body).toEqual({ planId: 'pro', period: 'year', offer: null, promoCode: 'HALF' })
    goTo.mockRestore()
  })

  it('shows the test subscription, changes it with the cabinet’s card, sends a failed renewal and ends the test at one press', async () => {
    const asked = stubApi({
      'PUT /api/admin/billing/test/subscription': () =>
        json({ ...HOLDING, subscription: { ...HOLDING.subscription, planId: 'plus' } }),
      'POST /api/admin/billing/test/events': () =>
        json({ ...HOLDING, subscription: { ...HOLDING.subscription, state: 'pastDue' } }),
      'POST /api/admin/billing/test/end': () => json(NOTHING_YET),
      'POST /api/admin/billing/test/customer-page': () => json({ url: 'https://creem.io/test/my-orders/login/cust' })
    })
    const { rerender } = renderIn('en', <TestPaymentsPanel initial={HOLDING} timeZone={ZONE} returned={false} />)

    expect(screen.getByTestId('test-subscription')).toHaveTextContent('Pro, daily (test store only)')
    expect(screen.getByTestId('test-lower-after')).toHaveTextContent('Bots, Topics in a bot')
    const events = within(screen.getByTestId('test-events'))
    expect(events.getByText('made here')).toBeInTheDocument()
    expect(events.getByText(/not handled yet/)).toBeInTheDocument()
    // The change of the cabinet (17.7), which says what is charged before the press and acts on the test subscription
    expect(screen.getByTestId('waiting-change')).toBeInTheDocument()

    // The test store's customer page, by the cabinet's card
    const goTo = jest.spyOn(customerPageBrowser, 'goTo').mockImplementation(() => undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Open the gateway’s page' }))
    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('https://creem.io/test/my-orders/login/cust')
    })
    goTo.mockRestore()

    fireEvent.click(screen.getByRole('radio', { name: 'Pro: $42 a year' }))
    expect(screen.getByTestId('change-terms')).toHaveTextContent('It begins at once')
    fireEvent.click(screen.getByRole('button', { name: 'Change my plan' }))
    await waitFor(() => {
      expect(asked.find(({ method }) => method === 'PUT')?.body).toEqual({ planId: 'pro', period: 'year' })
    })
    // The page is read again, and the panel shows what the server read
    const yearly: AdminTestPayments = {
      ...HOLDING,
      subscription: { ...HOLDING.subscription, period: 'year' } as AdminTestPayments['subscription']
    }
    rerender(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <TestPaymentsPanel initial={yearly} timeZone={ZONE} returned={false} />
      </NextIntlClientProvider>
    )
    await waitFor(() => {
      expect(screen.getByTestId('test-subscription')).toHaveTextContent('Pro, daily')
    })

    fireEvent.click(screen.getByRole('button', { name: 'A failed renewal' }))
    await waitFor(() => {
      expect(screen.getByTestId('test-subscription-state')).toHaveTextContent('A renewal failed')
    })
    expect(asked.find(({ path }) => path.endsWith('/events'))?.body).toEqual({ kind: TEST_EVENT.Failed })
    expect(screen.queryByRole('button', { name: 'Change my plan' })).not.toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'End the test now' })).toBeEnabled()
    })
    fireEvent.click(screen.getByRole('button', { name: 'End the test now' }))
    await waitFor(() => {
      expect(screen.queryByTestId('test-subscription')).not.toBeInTheDocument()
    })
  })

  it('cancels the test subscription in two presses, begins a test trial, reads again after the store and says a refusal', async () => {
    const asked = stubApi({
      'DELETE /api/admin/billing/test/subscription': () =>
        json({ ...HOLDING, subscription: { ...HOLDING.subscription, state: 'ending', next: null } }),
      'POST /api/admin/billing/test/trial': () => refusal(API_ERROR_CODE.TrialRunning, 409),
      'GET /api/admin/billing/test': () => json({ ...HOLDING, trialEndsAt: '2027-01-26T12:00:00.000Z' })
    })
    renderIn('en', <TestPaymentsPanel initial={HOLDING} timeZone={ZONE} returned />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel my plan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel the plan' }))
    await waitFor(() => {
      expect(
        asked.some(({ method, path }) => method === 'DELETE' && path.endsWith('/admin/billing/test/subscription'))
      ).toBe(true)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Begin a test trial' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Read again' })).toBeEnabled()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }))
    await waitFor(() => {
      expect(screen.getByTestId('test-trial')).toHaveTextContent('A test trial runs until')
    })
    expect(screen.getByRole('status')).toHaveTextContent('You are back from the test store')
  })

  it('says when no test store is set, and buys nothing then', () => {
    renderIn('en', <TestPaymentsPanel initial={{ ...NOTHING_YET, store: false }} timeZone={ZONE} returned={false} />)

    expect(screen.getByTestId('no-test-store')).toHaveTextContent('No test store is set')
    expect(screen.getByRole('button', { name: 'Buy: Plus, monthly' })).toBeDisabled()
  })

  it('opens for an admin with billing.test, with what the server read, and says when the store sent them back', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.BillingTest], secondFactor: true })
    mockRead.mockResolvedValue(HOLDING)

    renderIn(
      'en',
      await TestPaymentsPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({ checkout: 'done' })
      })
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Test payments' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('You are back from the test store')
  })

  it('does not exist for an admin without the permission', async () => {
    mockSession.mockResolvedValue(ADMIN)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.BuyingManage], secondFactor: true })

    await expect(
      TestPaymentsPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) })
    ).rejects.toThrow('NOT_FOUND')
  })
})

describe('the words of the page of test payments, in every language (task 17.15)', () => {
  it.each([...LOCALES])('has every state, event, outcome, plan and limit in %s', (locale) => {
    const words = messages[locale].AdminTestPayments
    const texts = [
      ...Object.values(words.state),
      ...Object.values(words.send),
      ...Object.values(words.outcome),
      ...Object.values(words.plans),
      ...Object.values(words.limit),
      ...Object.values(words.offer),
      words.testMode,
      messages[locale].AdminBuying.noLiveStore
    ]
    expect(texts.every((text) => text.trim() !== '')).toBe(true)
  })
})
