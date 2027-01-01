import type {
  Account,
  AdminBillingEvent,
  AdminSubscription,
  BillingList,
  OwnAccess,
  UserBilling
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import BillingPage from '../../src/app/[locale]/admin/billing/page'
import { ADMIN_PAGES } from '../../src/lib/admin/pages'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ POST: (path: string, init: unknown) => mockPost(path, init) })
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
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const SEARCH = 'POST /api/admin/billing/search'
const DETAILS = `GET /api/admin/users/${ANN}/billing`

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
  periodEnd: '2027-02-20T10:00:00.000Z',
  next: null,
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

const live: BillingList = {
  subscriptions: [subscription(1, { mode: 'live', user: { id: ANN, email: 'live@example.com' } })],
  next: null
}

beforeEach(() => {
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.BillingView]))
  mockPost.mockReset()
  mockPost.mockResolvedValue({ data: live, response: { status: 200 } })
})

describe('the page Billing of the admin area (task 17.8)', () => {
  it('is in the menu for billing.view and opens for it alone', async () => {
    expect(ADMIN_PAGES.find(({ path }) => path === '/billing')?.permissions).toEqual([PERMISSION.BillingView])
    mockAccess.mockResolvedValue(access([PERMISSION.BuyingManage, PERMISSION.UsersView]))

    await expect(BillingPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows the live subscriptions first, each said in words and marked, with the plan, the price and the day the paid period ends', async () => {
    renderIn('en', await BillingPage({ params: page() }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Billing of the users')
    expect(mockPost).toHaveBeenCalledWith('/admin/billing/search', { body: { mode: 'live' } })
    expect(screen.getByTestId('billing-mode-note')).toHaveTextContent('Live payments: real money')
    expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'true')
    const rows = within(screen.getByRole('table', { name: 'Subscriptions, Live' })).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(rows[1]).toHaveTextContent('live@example.com')
    expect(rows[1]).toHaveTextContent('plus · month · $3')
    expect(rows[1]).toHaveTextContent('Active')
    expect(rows[1]).toHaveTextContent('Feb 20, 2027')
    expect(rows[1]).toHaveTextContent('sub_1')
    expect(rows[1]?.querySelector('[data-mode="live"]')).not.toBeNull()
  })

  it('moves to the test ones apart, says that they are test, and asks for them by mode', async () => {
    const asked = stubApi({
      [SEARCH]: () => json({ subscriptions: [subscription(2)], next: null })
    })
    renderIn('en', await BillingPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Test' }))

    expect(await screen.findByRole('table', { name: 'Subscriptions, Test' })).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ mode: 'test' })
    expect(screen.getByTestId('billing-mode-note')).toHaveTextContent('with no real money')
    expect(screen.getByRole('button', { name: 'Test' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Live' })).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('[data-mode="test"]')).not.toBeNull()
    expect(document.querySelector('[data-mode="live"]')).toBeNull()
  })

  it('filters by a state and by a part of the email, of the mode that is shown, and refuses a part that is too short', async () => {
    const asked = stubApi({ [SEARCH]: () => json({ subscriptions: [], next: null }) })
    renderIn('en', await BillingPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'pastDue' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'an' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(await screen.findByText('Write at least 3 letters of the address.')).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ann@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))

    await waitFor(() => {
      expect(screen.getByText('No subscription matches.')).toBeInTheDocument()
    })
    expect(asked[0]?.body).toEqual({ mode: 'live', state: 'pastDue', email: 'ann@' })
  })

  it('shows older ones of the same search after the first page, and says when that fails', async () => {
    const next = { startedAt: '2027-01-20T10:00:00.000Z', id: subscription(1).id }
    mockPost.mockResolvedValue({ data: { ...live, next }, response: { status: 200 } })
    const answers = [
      json({ subscriptions: [subscription(3, { mode: 'live' })], next: null }),
      refusal('permission_missing', 403)
    ]
    const asked = stubApi({ [SEARCH]: () => answers.shift() ?? json({}) })
    renderIn('en', await BillingPage({ params: page() }))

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
        subscription(2, { state: 'ended', endReason: 'refund', endedAt: '2027-02-01T10:00:00.000Z' })
      ],
      events: [
        event('evt_1', { kind: 'refunded', gatewayKind: 'refund.created', mode: 'test', outcome: 'applied' }),
        event('evt_2', { kind: 'paymentFailed', mode: 'live', outcome: 'older', gatewayKind: 'subscription.past_due' }),
        event('evt_3', { kind: 'paid', mode: 'live', handledAt: null, outcome: null })
      ]
    }
    const asked = stubApi({ [DETAILS]: () => json(billing) })
    renderIn('en', await BillingPage({ params: page() }))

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
    expect(card.textContent?.toLowerCase()).not.toMatch(/card number|secret|whsec/)
    expect(screen.getByText(/Plan held now: plus/)).toBeInTheDocument()
  })

  it('gives no way to open an erased account, which the list says is erased', async () => {
    mockPost.mockResolvedValue({
      data: { subscriptions: [subscription(4, { user: null })], next: null },
      response: { status: 200 }
    })
    renderIn('en', await BillingPage({ params: page() }))

    expect(screen.getByText('Erased account')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument()
  })

  it('has the same words in every language as in English', async () => {
    const { messages } = await import('../../src/i18n/messages')
    const shape = (value: unknown): string[] =>
      typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, each]) => shape(each).map((path) => `${key}.${path}`))
        : ['']
    for (const locale of ['uk', 'ru', 'fr', 'de', 'pl'] as const) {
      expect(shape(messages[locale].AdminBilling)).toEqual(shape(messages.en.AdminBilling))
    }
  })
})
