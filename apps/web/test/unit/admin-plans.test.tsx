import {
  type Account,
  type AdminPlan,
  type AdminPlans,
  type OwnAccess,
  PERMISSION,
  type SalesRequests
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import PlansPage from '../../src/app/[locale]/admin/plans/page'
import { PlansPanel } from '../../src/components/admin/plans-panel'
import { UserPlanCard } from '../../src/components/admin/user-plan-card'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { centsOf, dollarsOf, formatUsd } from '../../src/lib/plans/money'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockRead = jest.fn<Promise<AdminPlans>, []>()
const mockRequests = jest.fn<Promise<SalesRequests>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/admin/read-admin', () => ({
  ...jest.requireActual<object>('../../src/lib/admin/read-admin'),
  readAdminPlans: (): Promise<AdminPlans> => mockRead(),
  readSalesRequests: (): Promise<SalesRequests> => mockRequests()
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/plans',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ZONE = 'Europe/Kyiv'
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
const price = (id: string, amountCents: number, atGateway = false): NonNullable<AdminPlan['prices']['month']> => ({
  id,
  amountCents,
  currency: 'USD',
  since: '2027-01-09T10:00:00.000Z',
  atGateway
})
const PLANS: AdminPlan[] = [
  {
    id: 'free',
    name: 'Free',
    position: 1,
    visible: true,
    paid: false,
    limits: LIMITS,
    prices: { month: null, year: null }
  },
  {
    id: 'plus',
    name: 'Plus',
    position: 2,
    visible: true,
    paid: true,
    limits: { ...LIMITS, bots: 2 },
    prices: {
      month: price('00000000-0000-4000-8000-000000000001', 300),
      year: price('00000000-0000-4000-8000-000000000002', 1800)
    }
  },
  {
    id: 'pro',
    name: 'Pro',
    position: 3,
    visible: false,
    paid: true,
    limits: { ...LIMITS, bots: 5 },
    prices: {
      month: price('00000000-0000-4000-8000-000000000003', 700, true),
      year: price('00000000-0000-4000-8000-000000000004', 4200, true)
    }
  }
]
const card = (name: string): HTMLElement => screen.getByRole('region', { name })

describe('the page of the plans (task 17.2)', () => {
  it('is in the sidebar for plans.manage and for no other permission', () => {
    const page = adminPageAt('/plans')
    expect(ADMIN_PAGES).toContain(page)
    expect(isOpenTo(page, [PERMISSION.PlansManage])).toBe(true)
    expect(isOpenTo(page, [PERMISSION.DefaultsManage, PERMISSION.UsersLimits])).toBe(false)
  })

  it('shows each plan with its place, whether the website shows it, its prices and its limits', () => {
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Free',
      'Plus',
      'Pro',
      'Requests of Contact sales'
    ])
    expect(within(card('Free')).getByText('Shown on the website')).toBeInTheDocument()
    expect(within(card('Free')).getByText('The free plan has no price to set.')).toBeInTheDocument()
    expect(within(card('Pro')).getByText('Hidden from the website')).toBeInTheDocument()
    expect(screen.getByTestId('plan-plus-now')).toHaveTextContent('Now: $3 a month, $18 a year')
    expect(screen.getByTestId('plan-plus-now')).toHaveTextContent('Not yet at the payment gateway.')
    expect(screen.getByTestId('plan-pro-now')).toHaveTextContent('Known at the payment gateway.')
    expect(within(card('Plus')).getByRole('textbox', { name: 'A month, $' })).toHaveValue('3.00')
    expect(within(card('Plus')).getByRole('textbox', { name: 'A year, $' })).toHaveValue('18.00')
    expect(within(card('Plus')).getByRole('textbox', { name: 'Bots' })).toHaveValue('2')
  })

  it('sets the prices in cents and shows the new price, which the existing subscriptions do not pay', async () => {
    const changed: AdminPlan = {
      ...(PLANS[1] as AdminPlan),
      prices: {
        month: price('00000000-0000-4000-8000-000000000009', 400, true),
        year: (PLANS[1] as AdminPlan).prices.year
      }
    }
    const asked = stubApi({ 'PUT /api/admin/plans/plus/prices': () => json({ plan: changed }) })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    fireEvent.change(within(card('Plus')).getByRole('textbox', { name: 'A month, $' }), { target: { value: '4' } })
    fireEvent.click(within(card('Plus')).getByRole('button', { name: 'Save the prices' }))

    await waitFor(() => {
      expect(screen.getByTestId('plan-plus-now')).toHaveTextContent('Now: $4 a month, $18 a year')
    })
    expect(asked).toEqual([
      { method: 'PUT', path: '/api/admin/plans/plus/prices', body: { monthCents: 400, yearCents: 1800 } }
    ])
    expect(screen.getByText('Saved. New subscriptions of Plus pay these prices.')).toBeInTheDocument()
  })

  it('refuses a price that is no amount before anything is sent, and fills the year with half of twelve months', () => {
    const asked = stubApi({})
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)
    const plus = within(card('Plus'))

    fireEvent.change(plus.getByRole('textbox', { name: 'A month, $' }), { target: { value: '3,5x' } })
    fireEvent.click(plus.getByRole('button', { name: 'Save the prices' }))
    expect(screen.getAllByText(/An amount in dollars, from 1 to 10000/)).toHaveLength(1)
    expect(asked).toEqual([])

    fireEvent.change(plus.getByRole('textbox', { name: 'A month, $' }), { target: { value: '4.5' } })
    fireEvent.click(plus.getByRole('button', { name: 'Half of twelve months' }))
    expect(plus.getByRole('textbox', { name: 'A year, $' })).toHaveValue('27.00')
    fireEvent.change(plus.getByRole('textbox', { name: 'A month, $' }), { target: { value: 'abc' } })
    fireEvent.click(plus.getByRole('button', { name: 'Half of twelve months' }))
    expect(plus.getByRole('textbox', { name: 'A year, $' })).toHaveValue('27.00')
  })

  it('tells that the gateway refused and changes nothing on the page', async () => {
    stubApi({
      'PUT /api/admin/plans/plus/prices': () => json({ code: 'internal', message: 'The gateway said no' }, 502)
    })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    fireEvent.click(within(card('Plus')).getByRole('button', { name: 'Save the prices' }))

    await waitFor(() => {
      expect(within(card('Plus')).getByRole('alert')).toBeInTheDocument()
    })
    expect(screen.getByTestId('plan-plus-now')).toHaveTextContent('Now: $3 a month')
  })

  it('renames and hides a plan', async () => {
    const changed: AdminPlan = { ...(PLANS[1] as AdminPlan), name: 'Plus+', visible: false }
    const asked = stubApi({ 'PUT /api/admin/plans/plus': () => json({ plan: changed }) })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)
    const plus = within(card('Plus'))

    fireEvent.change(plus.getByRole('textbox', { name: 'Name' }), { target: { value: 'Plus+' } })
    fireEvent.click(plus.getByRole('checkbox', { name: 'Show this plan on the website' }))
    fireEvent.click(plus.getByRole('button', { name: 'Save the name and the visibility' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Plus+' })).toBeInTheDocument()
    })
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/plans/plus', body: { name: 'Plus+', visible: false } }])
    expect(within(card('Plus+')).getByText('Hidden from the website')).toBeInTheDocument()
  })

  it('shows a paid plan with no price as empty fields, and the later of the two moments as the time of the prices', () => {
    const bare: AdminPlan = { ...(PLANS[1] as AdminPlan), prices: { month: null, year: null } }
    const newer: AdminPlan = {
      ...(PLANS[2] as AdminPlan),
      prices: {
        month: price('00000000-0000-4000-8000-000000000005', 700, true),
        year: { ...price('00000000-0000-4000-8000-000000000006', 4200, true), since: '2027-01-10T10:00:00.000Z' }
      }
    }
    renderIn('en', <PlansPanel requests={[]} initial={[bare, newer]} timeZone={ZONE} />)

    expect(screen.queryByTestId('plan-plus-now')).not.toBeInTheDocument()
    expect(within(card('Plus')).getByRole('textbox', { name: 'A month, $' })).toHaveValue('')
    expect(within(card('Plus')).getByRole('textbox', { name: 'A year, $' })).toHaveValue('')
    expect(screen.getByTestId('plan-pro-now')).toHaveTextContent('Jan 10, 2027')
  })

  it('refuses an empty name before it sends anything', () => {
    const asked = stubApi({})
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    fireEvent.change(within(card('Plus')).getByRole('textbox', { name: 'Name' }), { target: { value: '  ' } })
    fireEvent.click(within(card('Plus')).getByRole('button', { name: 'Save the name and the visibility' }))

    expect(screen.getByText('A name of 1 to 40 characters.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('moves a plan up or down and shows the order the API answers, with the first and the last not movable', async () => {
    const moved = [PLANS[1], PLANS[0], PLANS[2]].map((plan, index) => ({ ...(plan as AdminPlan), position: index + 1 }))
    const asked = stubApi({ 'PUT /api/admin/plans-order': () => json({ plans: moved }) })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    expect(screen.getByRole('button', { name: 'Move Free up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Pro down' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Move Plus up' }))

    await waitFor(() => {
      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
        'Plus',
        'Free',
        'Pro',
        'Requests of Contact sales'
      ])
    })
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/plans-order', body: { ids: ['plus', 'free', 'pro'] } }])
    fireEvent.click(screen.getByRole('button', { name: 'Move Plus down' }))
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ ids: ['free', 'plus', 'pro'] })
  })

  it('saves the limits of a plan on this page, by the route that plans.manage opens', async () => {
    const asked = stubApi({ 'PUT /api/admin/plans/plus/limits': () => json({ changed: true }) })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)
    const plus = within(card('Plus'))

    fireEvent.change(plus.getByRole('textbox', { name: 'Bots' }), { target: { value: '6' } })
    fireEvent.click(plus.getByRole('button', { name: 'Save the limits of Plus' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ path: '/api/admin/plans/plus/limits', body: { bots: 6, topicsPerBot: 2 } })
  })

  it('shows what the route reads for an admin with the permission, and is not found for one without it', async () => {
    mockSession.mockResolvedValue({
      id: 'a',
      email: 'admin@example.com',
      access: 'active',
      eraseAt: null,
      timeZone: 'UTC'
    } as Account)
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.PlansManage], secondFactor: true })
    mockRead.mockResolvedValue({ plans: PLANS })
    mockRequests.mockResolvedValue({ requests: [] })

    renderIn('en', await PlansPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument()
    expect(screen.getByTestId('plan-pro-now')).toBeInTheDocument()
    mockAccess.mockResolvedValue({ roles: [], permissions: [PERMISSION.DefaultsManage], secondFactor: true })
    await expect(PlansPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')
  })

  it('answers a refusal of the API for a plan that is gone', async () => {
    stubApi({ 'PUT /api/admin/plans/plus': () => refusal('not_found', 404) })
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    fireEvent.click(within(card('Plus')).getByRole('button', { name: 'Save the name and the visibility' }))

    await waitFor(() => {
      expect(within(card('Plus')).getByRole('alert')).toBeInTheDocument()
    })
  })
})

const CUSTOM: AdminPlan = {
  id: 'custom',
  name: 'Contact sales',
  position: 4,
  visible: false,
  paid: false,
  limits: LIMITS,
  prices: { month: null, year: null }
}
const REQUEST = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Dana <b>Bold</b>',
  email: 'dana@example.org',
  message: 'Forty bots\nfor a newsroom <script>alert(1)</script>',
  createdAt: '2027-01-10T09:00:00.000Z'
}

describe('the plan "Contact sales" in the admin area (task 17.10)', () => {
  it('has a card with no price to set, which says that the plan is agreed with each customer, and its switch', () => {
    renderIn('en', <PlansPanel requests={[]} initial={[...PLANS, CUSTOM]} timeZone={ZONE} />)

    const custom = card('Contact sales')
    expect(within(custom).getByText('Hidden from the website')).toBeInTheDocument()
    expect(within(custom).getAllByText(/agreed with each customer/).length).toBeGreaterThan(0)
    expect(within(custom).queryByRole('textbox', { name: 'A month, $' })).not.toBeInTheDocument()
    expect(within(custom).getByRole('checkbox', { name: 'Show this plan on the website' })).not.toBeChecked()
  })

  it('lists the requests as text and deletes one, keeping the others', async () => {
    const other = { ...REQUEST, id: '00000000-0000-4000-8000-0000000000a2', name: 'Eli' }
    const asked = stubApi({
      [`DELETE /api/admin/sales-requests/${REQUEST.id}`]: () => json({ requests: [other] })
    })
    renderIn('en', <PlansPanel requests={[REQUEST, other]} initial={PLANS} timeZone={ZONE} />)
    const requests = card('Requests of Contact sales')

    expect(within(requests).getByText('Dana <b>Bold</b>', { exact: false })).toBeInTheDocument()
    expect(requests.querySelector('script, b')).toBeNull()
    expect(within(requests).getAllByRole('link', { name: 'dana@example.org' })[0]).toHaveAttribute(
      'href',
      'mailto:dana%40example.org'
    )
    fireEvent.click(within(requests).getByRole('button', { name: 'Delete the request of Dana <b>Bold</b>' }))

    await waitFor(() => {
      expect(within(requests).queryByText('Dana <b>Bold</b>', { exact: false })).not.toBeInTheDocument()
    })
    expect(within(requests).getByText('Eli', { exact: false })).toBeInTheDocument()
    expect(asked).toEqual([{ method: 'DELETE', path: `/api/admin/sales-requests/${REQUEST.id}`, body: undefined }])
  })

  it('says that no request waits when there is none', () => {
    renderIn('en', <PlansPanel requests={[]} initial={PLANS} timeZone={ZONE} />)

    expect(within(card('Requests of Contact sales')).getByText('No request waits for an answer.')).toBeInTheDocument()
  })

  it('gives a user a plan of the catalog by hand, and tells the page which', async () => {
    const asked = stubApi({
      'PUT /api/admin/users/00000000-0000-4000-8000-0000000000b1/plan': () => json({ plan: 'custom' })
    })
    const given = jest.fn<undefined, [string]>()
    renderIn(
      'en',
      <UserPlanCard
        userId="00000000-0000-4000-8000-0000000000b1"
        plan="free"
        plans={[...PLANS, CUSTOM].map(({ id, name }) => ({ id, name }))}
        onGiven={given}
      />
    )

    fireEvent.change(screen.getByRole('combobox', { name: 'Plan' }), { target: { value: 'custom' } })
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))

    await waitFor(() => {
      expect(given).toHaveBeenCalledWith('custom')
    })
    expect(asked).toEqual([
      { method: 'PUT', path: '/api/admin/users/00000000-0000-4000-8000-0000000000b1/plan', body: { plan: 'custom' } }
    ])
    expect(screen.getByRole('status')).toHaveTextContent('Done. The user has the plan now.')
  })

  it('names a plan the catalog lacks, and answers a refusal of the API', async () => {
    stubApi({ 'PUT /api/admin/users/00000000-0000-4000-8000-0000000000b1/plan': () => refusal('not_found', 404) })
    renderIn(
      'en',
      <UserPlanCard userId="00000000-0000-4000-8000-0000000000b1" plan="old" plans={[]} onGiven={jest.fn()} />
    )

    expect(screen.getByRole('option', { name: 'old' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Give the plan' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
  })
})

describe('the dollars of the prices', () => {
  it('are written whole when they are whole and with cents when they are not', () => {
    expect([300, 1800, 750, 5, 100000].map(formatUsd)).toEqual(['$3', '$18', '$7.50', '$0.05', '$1000'])
    expect([300, 5, 750].map(dollarsOf)).toEqual(['3.00', '0.05', '7.50'])
  })

  it('are read from a text of dollars and cents, and a text that is no amount is no number', () => {
    expect(['3', '3.5', '3.50', ' 12.05 ', '0.01'].map(centsOf)).toEqual([300, 350, 350, 1205, 1])
    for (const text of ['', 'x', '3,5', '3.555', '-1', '1e3', '123456']) expect(centsOf(text)).toBeNaN()
  })
})

describe('the words of the page of the plans, in every language', () => {
  it.each([...LOCALES])('has every word in %s', (locale) => {
    const words = messages[locale]
    const texts = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : Object.values(value as Record<string, unknown>).flatMap(texts)
    for (const text of [
      ...texts(words.AdminPlans),
      ...texts(words.Admin.plansPage),
      words.Admin.plans,
      words.Plans.price
    ]) {
      expect(text.trim()).not.toBe('')
    }
    expect(Object.keys(words.AdminPlans).sort()).toEqual(Object.keys(messages.en.AdminPlans).sort())
    for (const action of ['plan_change', 'plan_order', 'plan_prices'] as const) {
      expect(words.AdminAudit.actions[action].trim()).not.toBe('')
    }
  })
})
