import type { Usage } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import CabinetPage from '../../src/app/[locale]/app/page'
import { LimitsCard } from '../../src/components/cabinet/limits-card'
import { waitFor } from '@testing-library/react'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockLimits = jest.fn<Promise<Usage>, []>()

const mockAccount = jest.fn<Promise<{ onboardingDone: boolean }>, []>()
const mockBots = jest.fn<Promise<{ id: string }[]>, []>()
const mockRuns = jest.fn<Promise<{ state: string }[] | null>, []>()
const mockRedirect = jest.fn<never, [string]>((to) => {
  throw new Error(`redirect ${to}`)
})

jest.mock('../../src/lib/bots/read-bots', () => ({ readBots: () => mockBots() }))
jest.mock('../../src/lib/bots/read-runs', () => ({ readRuns: () => mockRuns() }))
jest.mock('../../src/lib/limits/read-limits', () => ({ readLimits: () => mockLimits() }))
jest.mock('../../src/lib/session/guards', () => ({ requireAccount: () => mockAccount() }))
jest.mock('next/navigation', () => ({
  ...jest.requireActual<object>('next/navigation'),
  useRouter: () => mockRouter,
  usePathname: () => '/en/app',
  redirect: (to: string) => mockRedirect(to)
}))

const params = Promise.resolve({ locale: 'en' })

const free: Usage = {
  plan: 'free',
  limits: {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20
  },
  botsUsed: 1,
  runsUsed: 1,
  runsLeft: 1
}

beforeEach(() => {
  mockBots.mockResolvedValue([{ id: 'b1' }])
  mockRuns.mockResolvedValue([])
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

  it('says no limit where a limit is unlimited, instead of a number', () => {
    renderIn(
      'en',
      <LimitsCard
        usage={{
          ...free,
          runsLeft: 'unlimited',
          limits: { ...free.limits, bots: 'unlimited', runsPer24Hours: 'unlimited' }
        }}
      />
    )

    expect(screen.getByRole('region', { name: 'Your plan: Free' })).toHaveTextContent('Runs leftNo limit')
    expect(screen.getByRole('region', { name: 'Your plan: Free' })).toHaveTextContent('Bots1, no limit')
  })

  it('shows no runs left when they are used up, and the id of a plan the website has no name for', () => {
    renderIn('en', <LimitsCard usage={{ ...free, plan: 'plus', runsUsed: 2, runsLeft: 0 }} />)

    expect(screen.getByRole('region', { name: 'Your plan: plus' })).toHaveTextContent('Runs left0 of 2')
  })

  it('fails, for the error page, when the API gives no limits', async () => {
    mockLimits.mockRejectedValue(new Error('The API answered 503 to the question of the limits'))

    await expect(CabinetPage({ params })).rejects.toThrow('503')
  })

  it.each([
    ['no run at all', []],
    ['only a run that showed no post', [{ state: 'failed' }, { state: 'skipped' }]],
    ['a bot that is gone', null]
  ])('leads a user who has neither finished nor skipped the setup to it, with %s', async (_of, runs) => {
    mockAccount.mockResolvedValue({ onboardingDone: false })
    mockRuns.mockResolvedValue(runs)

    await expect(CabinetPage({ params })).rejects.toThrow('redirect /en/app/welcome')
  })

  it('does not ask a user whose bot has run already to set one up again, and ends their setup', async () => {
    mockAccount.mockResolvedValue({ onboardingDone: false })
    mockRuns.mockResolvedValue([{ state: 'previewed' }])
    let answered = refusal('validation_failed', 400)
    let asked = stubApi({ 'PATCH /api/account': () => answered })
    const first = renderIn('en', await CabinetPage({ params }))
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(mockRouter.refresh).not.toHaveBeenCalled()
    first.unmount()

    // A request that never gets an answer is not the user's concern: the next visit tries again
    const cut = stubApi({})
    const second = renderIn('en', await CabinetPage({ params }))
    await waitFor(() => {
      expect(cut).toHaveLength(1)
    })
    second.unmount()
    asked = stubApi({ 'PATCH /api/account': () => answered })

    answered = json({})
    renderIn('en', await CabinetPage({ params }))

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
    expect(asked.at(-1)).toMatchObject({ body: { onboardingDone: true } })
    expect(mockRedirect).not.toHaveBeenCalled()
  })
})
