import { UNLIMITED, type Plans } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import PlansRoute, { generateMetadata as plansMetadata } from '../../src/app/[locale]/(site)/plans/page'
import CheckoutRoute, { generateMetadata as checkoutMetadata } from '../../src/app/[locale]/(site)/checkout/page'
import { checkoutPlanOf } from '../../src/components/plans/checkout-page'
import { PlansPage } from '../../src/components/plans/plans-page'
import { readPlans } from '../../src/lib/plans/read-plans'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/plans',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))
jest.mock('next-intl/server', () => ({ getTranslations: () => Promise.resolve((key: string) => key) }))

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
const PLANS: Plans = { plans: [{ id: 'free', limits: FREE }] }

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
    'shows the four plans in %s, the limits of the one the code defines and the way on for each',
    (locale, names, bots, days, choose, start) => {
      renderIn(locale, <PlansPage plans={PLANS} />)

      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(names)
      const free = screen.getAllByRole('listitem')[0]
      if (free === undefined) throw new Error('no plan')
      expect(within(free).getByText(bots).nextElementSibling).toHaveTextContent('1')
      expect(within(free).getByText(days)).toBeInTheDocument()
      expect(within(free).getByRole('link', { name: start })).toHaveAttribute('href', `/${locale}/sign-up`)
      expect(screen.getByRole('link', { name: choose })).toHaveAttribute('href', `/${locale}/checkout?plan=plus`)
      expect(screen.getAllByText(/payments open|відкриються платежі/)).toHaveLength(3)
    }
  )

  it('says "no limit" for a limit that has none', () => {
    renderIn('en', <PlansPage plans={{ plans: [{ id: 'free', limits: { ...FREE, bots: UNLIMITED } }] }} />)

    expect(screen.getByText('Bots').nextElementSibling).toHaveTextContent('No limit')
  })

  it('shows the plans the API lists, and the route is the page of them', async () => {
    stubApi({ 'GET /api/plans': () => json(PLANS) })

    renderIn('en', await PlansRoute())

    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument()
  })
})

describe('the titles of the pages', () => {
  it('are the names of the pages, as the translator says them', async () => {
    expect(await plansMetadata()).toEqual({ title: 'title', description: 'lead' })
    expect(await checkoutMetadata()).toEqual({ title: 'title' })
  })
})

describe('the checkout', () => {
  it.each([
    ['en', 'plus', 'You chose the plan Plus.', 'Payments are not open yet'],
    ['uk', 'pro', 'Ви обрали план «Про».', 'Платежі ще не відкрито']
  ] as const)('names the plan chosen in %s and says that payments come later', async (locale, plan, chosen, later) => {
    renderIn(locale, await CheckoutRoute({ searchParams: Promise.resolve({ plan }) }))

    expect(screen.getByText(chosen)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(later)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: locale === 'en' ? 'See the plans' : 'Дивитися плани' })).toHaveAttribute(
      'href',
      `/${locale}/plans`
    )
  })

  it('names no plan for a value that is not a paid plan', async () => {
    renderIn('en', await CheckoutRoute({ searchParams: Promise.resolve({ plan: 'free' }) }))

    expect(screen.getByText('No plan is chosen yet.')).toBeInTheDocument()
    expect(checkoutPlanOf(['plus'])).toBeNull()
    expect(checkoutPlanOf(undefined)).toBeNull()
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
