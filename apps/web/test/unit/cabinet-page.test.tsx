import type { BotList, Run, Usage } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import CabinetPage from '../../src/app/[locale]/app/page'
import { LimitsCard } from '../../src/components/cabinet/limits-card'
import { waitFor } from '@testing-library/react'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockLimits = jest.fn<Promise<Usage>, []>()

const mockAccount = jest.fn<Promise<{ onboardingDone: boolean }>, []>()
const onServiceKeys = { value: false }
const mockBots = jest.fn<Promise<BotList['bots']>, []>()
const mockRuns = jest.fn<Promise<Pick<Run, 'state' | 'updatedAt'>[] | null>, [string]>()
const mockRedirect = jest.fn<never, [string]>((to) => {
  throw new Error(`redirect ${to}`)
})

jest.mock('../../src/lib/bots/read-standing', () => ({
  ...jest.requireActual<object>('../../src/lib/bots/read-standing'),
  readStanding: () => Promise.resolve({ access: 'owner', ownerName: 'Owner', guests: 0, lastSaved: null }),
  readSharing: () => Promise.resolve({ shared: [], guestCounts: {} }),
  readMyInvitations: () => Promise.resolve([])
}))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBots: () => mockBots() }))
jest.mock('../../src/lib/bots/read-runs', () => ({ readRuns: (botId: string) => mockRuns(botId) }))
jest.mock('../../src/lib/keys/read-keys', () => ({ readOnServiceKeys: () => Promise.resolve(onServiceKeys.value) }))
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
    dataRequestTestsPerDay: 20,
    sentenceLength: 500,
    guestsPerBot: 1
  },
  botsUsed: 1,
  runsUsed: 1,
  runsLeft: 1
}

const bot = (n: number, more: Partial<BotList['bots'][number]> = {}): BotList['bots'][number] => ({
  id: `00000000-0000-4000-8000-00000000000${n.toString()}`,
  name: `Bot ${n.toString()}`,
  state: 'active',
  version: 1,
  updatedAt: '2026-12-01T10:00:00.000Z',
  nextRunAt: '2026-12-25T10:00:00.000Z',
  ...more
})

beforeEach(() => {
  jest.clearAllMocks()
  mockBots.mockResolvedValue([bot(1)])
  mockRuns.mockResolvedValue([])
  mockLimits.mockResolvedValue(free)
  mockAccount.mockResolvedValue({ onboardingDone: true })
  onServiceKeys.value = false
})

describe('the home page of the cabinet', () => {
  it.each([
    [
      'en',
      'Cabinet',
      'Your plan: Free',
      [
        ['Runs left', '1 of 2'],
        ['Bots', '1 of 1'],
        ['Longest sentence for a bot', '500 characters'],
        ['People a bot may be shared with', '1']
      ]
    ],
    [
      'uk',
      'Кабінет',
      'Ваш тариф: Безкоштовний',
      [
        ['Залишилось запусків', '1 із 2'],
        ['Боти', '1 із 1'],
        ['Найдовше речення для бота', '500 символів'],
        ['Скільком людям можна відкрити бота', '1']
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

  it.each([
    [false, 'Your bots search and write with your own keys of the providers.'],
    [true, 'Your bots work on the service’s keys: you need none of your own.']
  ])('says in the card of the keys whether the bots are on the service’s keys (13.21: %s)', async (on, lead) => {
    onServiceKeys.value = on

    renderIn('en', await CabinetPage({ params }))

    expect(screen.getByText(lead)).toBeInTheDocument()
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
    mockRuns.mockResolvedValue(runs as never)

    await expect(CabinetPage({ params })).rejects.toThrow('redirect /en/app/welcome')
  })

  it('does not ask a user whose bot has run already to set one up again, and ends their setup', async () => {
    mockAccount.mockResolvedValue({ onboardingDone: false })
    mockRuns.mockResolvedValue([{ state: 'previewed', updatedAt: '2026-12-02T10:00:00.000Z' }])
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

  describe('the list of the bots (I-184)', () => {
    const published = { state: 'published', updatedAt: '2026-12-02T10:00:00.000Z' } as const

    it.each([
      ['en', 'You have no bots yet.', 'Make the first bot'],
      ['uk', 'Ботів поки немає.', 'Створити першого бота']
    ] as const)('says there is no bot, once, and leads to making one in %s', async (locale, none, make) => {
      mockBots.mockResolvedValue([])

      renderIn(locale, await CabinetPage({ params: Promise.resolve({ locale }) }))

      expect(screen.getByText(none)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: make })).toHaveAttribute('href', `/${locale}/app/bots`)
      expect(screen.queryByText('Your bots will appear here.')).toBeNull()
      expect(mockRuns).not.toHaveBeenCalled()
    })

    it.each([
      ['en', 'Active', 'Published', 'All bots (1)'],
      ['uk', 'Працює', 'Опубліковано', 'Усі боти (1)']
    ] as const)(
      'lists a bot with its link, its state, its next run and its last result in %s',
      async (locale, state, result, all) => {
        mockRuns.mockResolvedValue([published])

        renderIn(locale, await CabinetPage({ params: Promise.resolve({ locale }) }))

        const card = screen.getByRole('region', { name: locale === 'en' ? 'Your bots' : 'Ваші боти' })
        expect(within(card).getByRole('link', { name: 'Bot 1' })).toHaveAttribute(
          'href',
          `/${locale}/app/bots/${bot(1).id}`
        )
        expect(within(card).getByText(state)).toBeInTheDocument()
        expect(within(card).getByText(result)).toBeInTheDocument()
        expect(within(card).getByRole('link', { name: all })).toHaveAttribute('href', `/${locale}/app/bots`)
      }
    )

    it('says that a bot has no run yet', async () => {
      mockRuns.mockResolvedValue([])

      renderIn('en', await CabinetPage({ params }))

      expect(screen.getByText('No runs yet')).toBeInTheDocument()
    })

    it('lists only the three newest of more bots, the newest first, with a link to all of them', async () => {
      mockBots.mockResolvedValue([1, 2, 3, 4, 5].map((n) => bot(n)))

      renderIn('en', await CabinetPage({ params }))

      const card = screen.getByRole('region', { name: 'Your bots' })
      expect(
        within(card)
          .getAllByRole('link')
          .map((link) => link.textContent)
      ).toEqual(['Bot 5', 'Bot 4', 'Bot 3', 'All bots (5)'])
      expect(mockRuns).toHaveBeenCalledTimes(3)
    })

    it('shows a bot that cannot be read as the list of the bots does, and asks no run of it', async () => {
      mockBots.mockResolvedValue([bot(1), bot(2, { unreadable: true })])

      renderIn('en', await CabinetPage({ params }))

      const card = screen.getByRole('region', { name: 'Your bots' })
      expect(within(card).getByRole('link', { name: 'Bot 2' })).toBeInTheDocument()
      expect(
        within(card).getByText('Its settings cannot be read now, so it does not run. Nothing is lost.')
      ).toBeInTheDocument()
      expect(within(card).getAllByText('Active')).toHaveLength(1)
      expect(mockRuns).toHaveBeenCalledTimes(1)
    })

    it('fails, for the error page, when the bots cannot be read: it never says that there are none', async () => {
      mockBots.mockRejectedValue(new Error('The API answered 503 to the question of the bots'))

      await expect(CabinetPage({ params })).rejects.toThrow('503')
    })

    it('fails, for the error page, when the runs of a listed bot cannot be read', async () => {
      mockRuns.mockRejectedValue(new Error('The API answered 503 to the question of the runs'))

      await expect(CabinetPage({ params })).rejects.toThrow('503')
    })

    it('keeps the setup that ends where a bot has run, with the list beside it', async () => {
      mockAccount.mockResolvedValue({ onboardingDone: false })
      mockRuns.mockResolvedValue([{ state: 'previewed', updatedAt: '2026-12-02T10:00:00.000Z' }])
      stubApi({ 'PATCH /api/account': () => json({}) })

      renderIn('en', await CabinetPage({ params }))

      expect(screen.getByRole('link', { name: 'Bot 1' })).toBeInTheDocument()
      expect(screen.queryByText('You have no bots yet.')).toBeNull()
    })

    it('reads the runs of every bot of a user who has not ended the setup, to see whether one has run', async () => {
      mockAccount.mockResolvedValue({ onboardingDone: false })
      mockBots.mockResolvedValue([1, 2, 3, 4, 5].map((n) => bot(n)))
      mockRuns.mockResolvedValue([{ state: 'failed', updatedAt: '2026-12-02T10:00:00.000Z' }])

      await expect(CabinetPage({ params })).rejects.toThrow('redirect /en/app/welcome')
      expect(mockRuns).toHaveBeenCalledTimes(5)
    })
  })
})
