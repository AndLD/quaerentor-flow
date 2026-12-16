import type { Usage } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import CabinetPage from '../../src/app/[locale]/app/page'
import { LimitsCard } from '../../src/components/cabinet/limits-card'
import { renderIn } from './render'

const mockLimits = jest.fn<Promise<Usage>, []>()

const mockAccount = jest.fn<Promise<{ onboardingDone: boolean }>, []>()
const mockRedirect = jest.fn<never, [string]>((to) => {
  throw new Error(`redirect ${to}`)
})

jest.mock('../../src/lib/limits/read-limits', () => ({ readLimits: () => mockLimits() }))
jest.mock('../../src/lib/session/guards', () => ({ requireAccount: () => mockAccount() }))
jest.mock('next/navigation', () => ({
  ...jest.requireActual<object>('next/navigation'),
  redirect: (to: string) => mockRedirect(to)
}))

const params = Promise.resolve({ locale: 'en' })

const free: Usage = {
  plan: 'free',
  limits: { bots: 1, topicsPerBot: 2, runsPer24Hours: 2, fixedItemsPerBot: 0, retentionDays: 14 },
  botsUsed: 1,
  runsUsed: 1,
  runsLeft: 1
}

beforeEach(() => {
  mockLimits.mockResolvedValue(free)
  mockAccount.mockResolvedValue({ onboardingDone: true })
})

describe('the home page of the cabinet', () => {
  it.each([
    [
      'en',
      'Cabinet',
      'Your plan: Free',
      [
        ['Runs left', '1 of 2'],
        ['Bots', '1 of 1']
      ]
    ],
    [
      'uk',
      'Кабінет',
      'Ваш тариф: Безкоштовний',
      [
        ['Залишилось запусків', '1 із 2'],
        ['Боти', '1 із 1']
      ]
    ]
  ] as const)('shows the plan, the runs left and the bots used in %s', async (locale, title, plan, figures) => {
    renderIn(locale, await CabinetPage({ params }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    const card = screen.getByRole('region', { name: plan })
    expect(
      within(card)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(figures.map(([label]) => label))
    expect(
      within(card)
        .getAllByRole('definition')
        .map((value) => value.textContent)
    ).toEqual(figures.map(([, value]) => value))
  })

  it('shows no runs left when they are used up, and the id of a plan the website has no name for', () => {
    renderIn('en', <LimitsCard usage={{ ...free, plan: 'plus', runsUsed: 2, runsLeft: 0 }} />)

    expect(screen.getByRole('region', { name: 'Your plan: plus' })).toHaveTextContent('Runs left0 of 2')
  })

  it('fails, for the error page, when the API gives no limits', async () => {
    mockLimits.mockRejectedValue(new Error('The API answered 503 to the question of the limits'))

    await expect(CabinetPage({ params })).rejects.toThrow('503')
  })

  it('leads a user who has neither finished nor skipped the onboarding to it', async () => {
    mockAccount.mockResolvedValue({ onboardingDone: false })

    await expect(CabinetPage({ params })).rejects.toThrow('redirect /en/app/welcome')
  })
})
