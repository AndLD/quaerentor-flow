import { API_ERROR_CODE, UNLIMITED, UNPAID_REGIONS, type Plans, type UnpaidRegion } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import PlansRoute, { generateMetadata as plansMetadata } from '../../src/app/[locale]/(site)/plans/page'
import CheckoutRoute, { generateMetadata as checkoutMetadata } from '../../src/app/[locale]/(site)/checkout/page'
import { browser } from '../../src/components/plans/checkout-button'
import { CheckoutPage, checkoutPlanOf } from '../../src/components/plans/checkout-page'
import { UnpaidRegions } from '../../src/components/plans/unpaid-regions'
import { readBuyingStatus } from '../../src/lib/billing/read-buying'
import { PlansPage } from '../../src/components/plans/plans-page'
import { readPlans } from '../../src/lib/plans/read-plans'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { type Asked, json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/plans',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))
jest.mock('next-intl/server', () => ({ getTranslations: () => Promise.resolve((key: string) => key) }))
jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => ({ value: 'secret' }) }) }))

const FREE = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}
const NO_PRICES = { month: null, year: null }
const PLUS = {
  ...FREE,
  bots: 2,
  topicsPerBot: 10,
  runsPer24Hours: 5,
  fixedItemsPerBot: 3,
  retentionDays: 30,
  guestsPerBot: 3
}
const PRO = {
  ...FREE,
  bots: 5,
  topicsPerBot: 12,
  runsPer24Hours: 5,
  fixedItemsPerBot: 5,
  retentionDays: 60,
  guestsPerBot: 10
}
const usd = (amountCents: number): { amountCents: number; currency: 'USD' } => ({ amountCents, currency: 'USD' })
const PLANS: Plans = {
  plans: [
    { id: 'free', name: 'Free', limits: FREE, prices: NO_PRICES },
    { id: 'plus', name: 'Plus', limits: PLUS, prices: { month: usd(300), year: usd(1800) } },
    { id: 'pro', name: 'Pro', limits: PRO, prices: { month: usd(750), year: usd(4200) } }
  ]
}

const CONTACT_SALES = { id: 'custom', name: 'Contact sales', limits: FREE, prices: NO_PRICES }
const WITH_CONTACT: Plans = { plans: [...PLANS.plans, CONTACT_SALES] }

describe('the plans page', () => {
  it.each([
    ['en', ['Free', 'Plus', 'Pro', 'Contact sales'], 'Bots', '14 days', 'Choose Plus', 'Start free'],
    [
      'uk',
      ['Безкоштовний', 'Плюс', 'Про', 'Зв’язатися з відділом продажів'],
      'Боти',
      '14 днів',
      'Обрати: Плюс',
      'Почати безкоштовно'
    ]
  ] as const)(
    'shows the four plans in %s, the limits of the free one and the way on for each',
    (locale, names, bots, days, choose, start) => {
      renderIn(locale, <PlansPage plans={WITH_CONTACT} />)

      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(names)
      const free = screen.getAllByRole('listitem')[0]
      if (free === undefined) throw new Error('no plan')
      expect(within(free).getByText(bots).nextElementSibling).toHaveTextContent('1')
      expect(within(free).getByText(days)).toBeInTheDocument()
      expect(within(free).getByRole('link', { name: start })).toHaveAttribute('href', `/${locale}/sign-up`)
      expect(screen.getByRole('link', { name: choose })).toHaveAttribute('href', `/${locale}/checkout?plan=plus`)
    }
  )

  it.each([
    ['en', '$3 a month or $18 a year', '$7.50 a month or $42 a year'],
    ['uk', '$3 на місяць або $18 на рік', '$7.50 на місяць або $42 на рік']
  ] as const)('shows the prices of the paid plans in %s and none for the free one', (locale, plus, pro) => {
    renderIn(locale, <PlansPage plans={PLANS} />)

    expect(screen.getAllByTestId('plan-price').map((price) => price.textContent)).toEqual([plus, pro])
    const [free, paidPlus] = screen.getAllByRole('listitem')
    expect(within(free ?? document.body).queryByTestId('plan-price')).not.toBeInTheDocument()
    expect(within(paidPlus ?? document.body).getAllByRole('definition')[0]).toHaveTextContent('2')
  })

  it('leaves out a plan that an admin hid, follows the order that was set and names a plan of its own by its name', () => {
    const [free, plus, pro] = PLANS.plans
    if (free === undefined || plus === undefined || pro === undefined) throw new Error('no plans')
    const team = { ...plus, id: 'team', name: 'Team' }

    renderIn('en', <PlansPage plans={{ plans: [pro, free, team, CONTACT_SALES] }} />)

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Pro',
      'Free',
      'Team',
      'Contact sales'
    ])
  })

  it('says "no limit" for a limit that has none', () => {
    renderIn(
      'en',
      <PlansPage
        plans={{ plans: [{ id: 'free', name: 'Free', limits: { ...FREE, bots: UNLIMITED }, prices: NO_PRICES }] }}
      />
    )

    expect(screen.getByText('Bots').nextElementSibling).toHaveTextContent('No limit')
  })

  it('shows the plans the API lists, and the route is the page of them', async () => {
    stubApi({ 'GET /api/plans': () => json(PLANS), 'GET /api/account': () => json({}, 401) })

    renderIn('en', await PlansRoute({ searchParams: Promise.resolve({}) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument()
    expect(screen.queryByTestId('checkout-done')).not.toBeInTheDocument()
  })

  it('tells a buyer whom the gateway sent back that the plan follows once the payment is confirmed (task 17.3)', async () => {
    stubApi({ 'GET /api/plans': () => json(PLANS), 'GET /api/account': () => json({}, 401) })

    renderIn('en', await PlansRoute({ searchParams: Promise.resolve({ checkout: 'done' }) }))

    expect(screen.getByTestId('checkout-done')).toHaveTextContent('as soon as the payment gateway confirms the payment')
  })
})

describe('the card "Contact sales" (task 17.10)', () => {
  const fill = (name: string, email: string, message: string): void => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Your name' }), { target: { value: name } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: email } })
    fireEvent.change(screen.getByRole('textbox', { name: 'What do you need?' }), { target: { value: message } })
  }

  it('is not on the page while the API does not list it, and then there is no form at all', () => {
    renderIn('en', <PlansPage plans={PLANS} />)

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Free',
      'Plus',
      'Pro'
    ])
    expect(screen.queryByRole('form', { name: 'Contact sales' })).not.toBeInTheDocument()
  })

  it('shows a form in place of limits and prices once it is listed, and sends what was written', async () => {
    const asked = stubApi({ 'POST /api/plans/contact': () => json({ sent: true }) })
    renderIn('en', <PlansPage plans={WITH_CONTACT} />)
    const card = screen.getByRole('heading', { level: 2, name: 'Contact sales' }).closest('li') as HTMLElement

    expect(within(card).queryByRole('definition')).not.toBeInTheDocument()
    expect(within(card).queryByTestId('plan-price')).not.toBeInTheDocument()
    fill('Dana', 'dana@example.org', 'Forty bots for a newsroom.')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Thank you. We will write to the email you gave.')
    expect(asked).toEqual([
      {
        method: 'POST',
        path: '/api/plans/contact',
        body: { name: 'Dana', email: 'dana@example.org', message: 'Forty bots for a newsroom.' }
      }
    ])
    expect(screen.queryByRole('textbox', { name: 'Your name' })).not.toBeInTheDocument()
  })

  it('sends nothing for an empty field or an address that is none, and says which field is wrong', () => {
    const asked = stubApi({})
    renderIn('en', <PlansPage plans={WITH_CONTACT} />)

    fill('', 'not an address', '')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(asked).toEqual([])
    expect(screen.getByText('A name of 1 to 100 characters.')).toBeInTheDocument()
    expect(screen.getByText('An email address, such as name@example.org.')).toBeInTheDocument()
    expect(screen.getByText('A message of 1 to 2000 characters.')).toBeInTheDocument()
  })

  it('keeps what was written and tells the visitor when the API refuses, for example for too many sendings', async () => {
    stubApi({ 'POST /api/plans/contact': () => refusal('too_many_attempts', 429) })
    renderIn('en', <PlansPage plans={WITH_CONTACT} />)

    fill('Dana', 'dana@example.org', 'Hello')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
    expect(screen.getByRole('textbox', { name: 'Your name' })).toHaveValue('Dana')
  })

  it('has its words in every language', () => {
    const texts = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : Object.values(value as Record<string, unknown>).flatMap(texts)
    for (const locale of LOCALES) {
      expect(Object.keys(messages[locale].Plans.contactForm).sort()).toEqual(
        Object.keys(messages.en.Plans.contactForm).sort()
      )
      expect(texts(messages[locale].Plans.contactForm).every((text) => text.trim() !== '')).toBe(true)
    }
  })
})

describe('the titles of the pages', () => {
  it('are the names of the pages, as the translator says them', async () => {
    expect(await plansMetadata()).toEqual({ title: 'title', description: 'lead' })
    expect(await checkoutMetadata()).toEqual({ title: 'title' })
  })
})

describe('the checkout', () => {
  const CLOSED = { open: false, unpaidRegions: [...UNPAID_REGIONS] }
  const OPEN = { ...CLOSED, open: true }
  const ACCOUNT = { id: '00000000-0000-4000-8000-00000000000a' }
  const api = (
    buying: typeof CLOSED,
    signedIn: boolean,
    checkout = (): Response => json({ url: 'https://pay.test/c/1' })
  ): Asked[] =>
    stubApi({
      'GET /api/plans': () => json(PLANS),
      'GET /api/billing/buying': () => json(buying),
      'GET /api/account': () => (signedIn ? json(ACCOUNT) : json({ code: 'unauthenticated', message: 'No' }, 401)),
      'POST /api/billing/checkout': checkout
    })

  it.each([
    ['en', 'plus', 'You chose the plan Plus.', 'Payments are not open yet'],
    ['uk', 'pro', 'Ви обрали план «Про».', 'Платежі ще не відкрито']
  ] as const)(
    'names the plan chosen in %s and, while buying is closed, says that payments come later',
    async (locale, plan, chosen, later) => {
      api(CLOSED, true)
      renderIn(locale, await CheckoutRoute({ searchParams: Promise.resolve({ plan }) }))

      expect(screen.getByText(chosen)).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent(later)
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      expect(screen.getByTestId('unpaid-regions')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: locale === 'en' ? 'See the plans' : 'Дивитися плани' })).toHaveAttribute(
        'href',
        `/${locale}/plans`
      )
    }
  )

  it('names no plan for a value that is not a paid plan, and offers no payment', async () => {
    api(OPEN, true)
    renderIn('en', await CheckoutRoute({ searchParams: Promise.resolve({ plan: 'free' }) }))

    expect(screen.getByText('No plan is chosen yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Go to payment' })).not.toBeInTheDocument()
    expect(checkoutPlanOf(['plus'])).toBeNull()
    expect(checkoutPlanOf(undefined)).toBeNull()
  })

  it('asks a visitor who is not signed in to sign in first, while buying is open (task 17.3)', async () => {
    api(OPEN, false)
    renderIn('en', await CheckoutRoute({ searchParams: Promise.resolve({ plan: 'plus' }) }))

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/sign-in')
    expect(screen.queryByRole('button', { name: 'Go to payment' })).not.toBeInTheDocument()
  })

  it('sends a signed-in buyer to the gateway’s page for the period chosen, at the price shown (task 17.3)', async () => {
    const asked = api(OPEN, true)
    const goTo = jest.spyOn(browser, 'goTo').mockImplementation(() => undefined)
    renderIn('en', await CheckoutRoute({ searchParams: Promise.resolve({ plan: 'plus' }) }))

    fireEvent.click(screen.getByRole('radio', { name: /A year, \$18/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Go to payment' }))

    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('https://pay.test/c/1')
    })
    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({ planId: 'plus', period: 'year' })
    expect(screen.getByText(/we never see your card/)).toBeInTheDocument()
  })

  it.each([
    [API_ERROR_CODE.BuyingClosed, 403, 'Buying is not open for your account yet.'],
    [API_ERROR_CODE.SubscriptionExists, 409, 'You have a subscription already'],
    [API_ERROR_CODE.GatewayRefused, 502, 'The payment gateway did not answer or refused']
  ])('says a refusal of the checkout, %s, in its own words (task 17.3)', async (code, status, words) => {
    api(OPEN, true, () => refusal(code, status))
    renderIn('en', await CheckoutRoute({ searchParams: Promise.resolve({ plan: 'pro' }) }))

    fireEvent.click(screen.getByRole('button', { name: 'Go to payment' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(words)
  })

  it('names the countries by the language and the regions of Ukraine by its own words (task 17.3)', () => {
    renderIn('uk', <UnpaidRegions />)

    const list = screen.getByTestId('unpaid-regions')
    expect(list).toHaveTextContent('Крим (регіон України)')
    expect(list).toHaveTextContent('Запорізька область (Україна)')
    expect(list).toHaveTextContent('Нідерландські Антильські острови')
    expect(list).toHaveTextContent('Білорусь')
    expect(list).not.toHaveTextContent('UA-')
  })

  it('shows a code the language has no name for as it is', () => {
    renderIn('en', <UnpaidRegions regions={['AA' as UnpaidRegion, 'BY']} />)

    expect(screen.getByTestId('unpaid-regions')).toHaveTextContent('AA, Belarus')
  })

  it('offers a plan sold by the year alone at the year, and the browser goes to the page given (task 17.3)', async () => {
    const asked = api(OPEN, true)
    const goTo = jest.spyOn(browser, 'goTo').mockImplementation(() => undefined)
    renderIn(
      'en',
      <CheckoutPage
        plan="pro"
        prices={{ month: null, year: { amountCents: 4200, currency: 'USD' } }}
        status={OPEN}
        signedIn
      />
    )

    expect(screen.queryByRole('radio', { name: /A month/ })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /A year, \$42/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Go to payment' }))
    await waitFor(() => {
      expect(goTo).toHaveBeenCalled()
    })
    expect(asked.find(({ method }) => method === 'POST')?.body).toEqual({ planId: 'pro', period: 'year' })
    goTo.mockRestore()
    browser.goTo('#paid')
    expect(window.location.hash).toBe('#paid')
  })

  it('throws for the error page when the API does not say whether buying is open (task 17.3)', async () => {
    stubApi({ 'GET /api/billing/buying': () => json({ code: 'internal', message: 'Down' }, 503) })

    await expect(readBuyingStatus()).rejects.toThrow('503')
  })
})

describe('the plans asked of the API on the server', () => {
  it('gives what the API lists, and throws for the error page when it does not answer', async () => {
    stubApi({ 'GET /api/plans': () => json(PLANS) })
    expect(await readPlans()).toEqual(PLANS)

    stubApi({ 'GET /api/plans': () => json({ code: 'internal', message: 'Down' }, 503) })
    await expect(readPlans()).rejects.toThrow('503')
  })
})
