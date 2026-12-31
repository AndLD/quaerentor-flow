import type {
  Account,
  LimitPreset,
  OwnAccess,
  Permission,
  ServiceDefaults,
  StarterCandidates,
  StarterSets,
  TestLimits
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import DefaultsPage from '../../src/app/[locale]/admin/defaults/page'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/defaults',
  useRouter: () => mockRouter,
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const admin = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const ROLE = '00000000-0000-4000-8000-000000000001'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ROLE, name: 'editors' }],
  permissions: [...permissions],
  secondFactor: true
})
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
const defaults: ServiceDefaults = {
  schedule: { times: ['09:00'] },
  newBotSearch: { googleNews: true, bingNews: false },
  plans: [{ id: 'free', limits: FREE }]
}
const NO_LIMIT = {
  bots: null,
  topicsPerBot: null,
  runsPer24Hours: null,
  fixedItemsPerBot: null,
  retentionDays: null,
  dataRequestTestsPerDay: null,
  sentenceLength: null,
  guestsPerBot: null
}
const pilot: LimitPreset = {
  id: '00000000-0000-4000-8000-0000000000b1',
  name: 'Pilot',
  limits: { ...NO_LIMIT, bots: 5 },
  updatedAt: '2026-12-22T10:00:00.000Z'
}
const BBC = '00000000-0000-4000-8000-0000000000c1'
const DW = '00000000-0000-4000-8000-0000000000c2'
const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const
const starterSets = (
  filled: Partial<Record<(typeof LANGUAGES)[number], StarterSets['sets'][number]['entries']>> = {}
): StarterSets => ({
  max: 20,
  sets: LANGUAGES.map((language) => ({ language, entries: filled[language] ?? [] }))
})
const BBC_ENTRY = {
  id: BBC,
  kind: 'feed',
  address: 'https://feeds.bbci.co.uk/ukrainian/rss.xml',
  name: 'BBC Ukrainian',
  given: true
} as const
const DW_ENTRY = { id: DW, kind: 'outlet', address: 'dw.com', name: 'Deutsche Welle', given: false } as const
const testLimits = { perUser: 3, perUserADay: 2 } as unknown as TestLimits
/** What the API answers to each route that the page reads. */
const ANSWERS: Record<string, unknown> = {
  '/admin/defaults': defaults,
  '/admin/defaults/starter-sets': starterSets(),
  '/admin/limit-presets': { presets: [pilot] },
  '/admin/service': { limits: testLimits }
}
const read = (path: string): Promise<unknown> => Promise.resolve({ data: ANSWERS[path], response: { status: 200 } })
const asked = (): string[] => mockGet.mock.calls.map(([path]) => path)
const page = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

const show = async (locale: 'en' | 'uk' = 'en'): Promise<void> => {
  renderIn(locale, await DefaultsPage({ params: page(locale) }))
}

beforeEach(() => {
  jest.clearAllMocks()
  ANSWERS['/admin/defaults'] = defaults
  ANSWERS['/admin/defaults/starter-sets'] = starterSets()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage]))
  mockGet.mockImplementation(read)
})

describe('the page of the defaults of the service in the admin area (task 13.14)', () => {
  it('is in the sidebar for defaults.manage and for users.limits, and no other permission', () => {
    const defaultsPage = adminPageAt('/defaults')
    expect(ADMIN_PAGES).toContain(defaultsPage)
    expect(isOpenTo(defaultsPage, [PERMISSION.DefaultsManage])).toBe(true)
    expect(isOpenTo(defaultsPage, [PERMISSION.UsersLimits])).toBe(true)
    expect(isOpenTo(defaultsPage, [PERMISSION.DashboardView, PERMISSION.PlansManage])).toBe(false)
  })

  it('does not exist without the permission, and asks the API for nothing', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView]))

    await expect(DefaultsPage({ params: page('en') })).rejects.toThrow('NOT_FOUND')
    expect(mockGet).not.toHaveBeenCalled()
  })

  it('shows the schedule of a new bot and the limits of each plan as they hold now, in either language', async () => {
    await show()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Defaults of the service')
    expect(within(screen.getByRole('form', { name: 'Schedule of a new bot' })).getByLabelText('Time 1')).toHaveValue(
      '09:00'
    )
    const plan = screen.getByRole('form', { name: 'Plan Free' })
    expect(within(plan).getByLabelText('Bots')).toHaveValue('1')
    expect(within(plan).getByLabelText('Tests of data requests in 24 hours')).toHaveValue('20')
  })

  it('names a plan that the messages do not know by its id, and shows a limit that is unlimited as an empty field', async () => {
    ANSWERS['/admin/defaults'] = { ...defaults, plans: [{ id: 'plus', limits: { ...FREE, bots: 'unlimited' } }] }
    await show()

    const plan = screen.getByRole('form', { name: 'Plan plus' })
    expect(within(plan).getByLabelText('Bots')).toHaveValue('')
    expect(within(plan).getByLabelText('Topics of a bot')).toHaveValue('2')
  })

  it('is in Ukrainian for a Ukrainian admin', async () => {
    await show('uk')

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Типові значення сервісу')
    expect(screen.getByRole('form', { name: 'Тариф Безкоштовний' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Розклад нового бота' })).toBeInTheDocument()
  })

  it('saves the schedule with its times in order, and refuses times too close with no request', async () => {
    const asked = stubApi({ 'PUT /api/admin/defaults/schedule': () => json({ changed: true }) })
    await show()
    const form = screen.getByRole('form', { name: 'Schedule of a new bot' })

    fireEvent.click(within(form).getByRole('button', { name: 'Add a time' }))
    fireEvent.change(within(form).getByLabelText('Time 2'), { target: { value: '09:30' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the schedule' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('Give at least one time of day')
    expect(asked).toHaveLength(0)

    fireEvent.change(within(form).getByLabelText('Time 2'), { target: { value: '07:00' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Save the schedule' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('The next bot made starts on this schedule.')
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { times: ['07:00', '09:00'] } })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('removes a time, and refuses a schedule with none', async () => {
    const asked = stubApi({})
    await show()
    const form = screen.getByRole('form', { name: 'Schedule of a new bot' })

    fireEvent.click(within(form).getByRole('button', { name: 'Remove time 1' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the schedule' }))

    expect(within(form).getByRole('alert')).toBeInTheDocument()
    expect(asked).toHaveLength(0)
  })

  it('shows the search services of a new bot, Google News on and Bing News off, and saves a pair that switches Bing News on (28.7)', async () => {
    const asked = stubApi({ 'PUT /api/admin/defaults/new-bot-search': () => json({ changed: true }) })
    await show()
    const form = screen.getByRole('form', { name: 'Search services of a new bot' })

    expect(within(form).getByRole('checkbox', { name: 'Google News' })).toBeChecked()
    expect(within(form).getByRole('checkbox', { name: 'Bing News' })).not.toBeChecked()
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Bing News' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the search services' }))

    expect(await within(form).findByRole('status')).toHaveTextContent('The next bot made starts with these services.')
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { googleNews: true, bingNews: true } })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('refuses to switch off the last search service that is on, with the reason and no request', async () => {
    const asked = stubApi({})
    await show()
    const form = screen.getByRole('form', { name: 'Search services of a new bot' })

    fireEvent.click(within(form).getByRole('checkbox', { name: 'Google News' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the search services' }))

    expect(within(form).getByRole('alert')).toHaveTextContent('One search service stays on')
    expect(asked).toHaveLength(0)
  })

  it('tells what the API refused when the search services are not saved', async () => {
    stubApi({
      'PUT /api/admin/defaults/new-bot-search': () =>
        json({ code: 'invalid_request', message: 'at least one search service must stay on' }, 400)
    })
    await show()
    const form = screen.getByRole('form', { name: 'Search services of a new bot' })

    fireEvent.click(within(form).getByRole('checkbox', { name: 'Bing News' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Save the search services' }))

    await waitFor(() => {
      expect(within(form).queryByRole('status')).not.toBeInTheDocument()
      expect(within(form).getByRole('alert')).toBeInTheDocument()
    })
  })

  it('shows the search services in Ukrainian', async () => {
    await show('uk')

    const form = screen.getByRole('form', { name: 'Пошукові сервіси нового бота' })
    expect(within(form).getByRole('checkbox', { name: 'Bing News' })).not.toBeChecked()
  })

  describe('the starter sets of sources (28.9)', () => {
    const section = (): HTMLElement => document.getElementById('starter-sets') as HTMLElement

    it('shows a set for each language, every one empty at first, in the section of the new bots', async () => {
      await show()

      const within_ = within(section())
      expect(section().parentElement?.id).toBe('new-bots')
      expect(within_.getByRole('heading', { level: 3, name: 'Starter sets of sources' })).toBeInTheDocument()
      for (const name of ['Ukrainian', 'English', 'Russian', 'French', 'German', 'Polish']) {
        expect(within_.getByRole('heading', { name: `${name}: 0 of 20` })).toBeInTheDocument()
      }
      expect(within_.getAllByText(/^Empty: a new bot in this language gets no source from here/)).toHaveLength(6)
    })

    it('shows the sources of a set in their order, and one that is not given now says so', async () => {
      ANSWERS['/admin/defaults/starter-sets'] = starterSets({ uk: [BBC_ENTRY, DW_ENTRY] })
      await show()

      const list = within(section()).getByRole('list', { name: 'Sources of the set: Ukrainian' })
      const rows = within(list).getAllByRole('listitem')
      expect(rows[0]).toHaveTextContent('BBC Ukrainian')
      expect(rows[1]).toHaveTextContent('Deutsche Welle')
      expect(within(rows[0] as HTMLElement).queryByText(/Not given now/)).not.toBeInTheDocument()
      expect(within(rows[1] as HTMLElement).getByText(/Not given now/)).toBeInTheDocument()
      expect(within(rows[0] as HTMLElement).getByRole('button', { name: 'Move BBC Ukrainian up' })).toBeDisabled()
      expect(within(rows[1] as HTMLElement).getByRole('button', { name: 'Move Deutsche Welle down' })).toBeDisabled()
    })

    it('moves a source down and takes one out, each saved at once as the new order of that language', async () => {
      ANSWERS['/admin/defaults/starter-sets'] = starterSets({ uk: [BBC_ENTRY, DW_ENTRY] })
      const taken = stubApi({ 'PUT /api/admin/defaults/starter-sets/uk': () => json({ changed: true }) })
      const asked = (): typeof taken => taken.filter(({ method }) => method === 'PUT')
      await show()

      fireEvent.click(screen.getByRole('button', { name: 'Move BBC Ukrainian down' }))
      await waitFor(() => {
        expect(asked()).toHaveLength(1)
      })
      fireEvent.click(await screen.findByRole('button', { name: 'Take Deutsche Welle out of the set' }))

      await waitFor(() => {
        expect(asked()).toHaveLength(2)
      })
      expect(asked()[0]).toMatchObject({ body: { entries: [DW, BBC] } })
      expect(asked()[1]).toMatchObject({ body: { entries: [BBC] } })
    })

    it('searches the library, and puts a source in the sets of the languages ticked, in one place', async () => {
      const found: StarterCandidates = { candidates: [{ ...BBC_ENTRY, languages: ['uk'] }] }
      const asked = stubApi({
        'POST /api/admin/defaults/starter-sets/search': () => json(found),
        [`PUT /api/admin/defaults/starter-sets/sources/${BBC}`]: () => json({ changed: true }),
        'GET /api/admin/defaults/starter-sets': () => json(starterSets({ uk: [BBC_ENTRY], de: [BBC_ENTRY] }))
      })
      await show()

      fireEvent.change(within(section()).getByRole('textbox', { name: 'Add a source' }), { target: { value: 'bbc' } })
      fireEvent.click(within(section()).getByRole('button', { name: 'Search' }))
      const group = await within(section()).findByRole('group', { name: 'Sets that BBC Ukrainian stands in' })
      expect(within(group).getByRole('checkbox', { name: 'Ukrainian' })).toBeChecked()
      expect(within(group).getByRole('checkbox', { name: 'German' })).not.toBeChecked()
      fireEvent.click(within(group).getByRole('checkbox', { name: 'German' }))
      fireEvent.click(within(section()).getByRole('button', { name: 'Save the sets of BBC Ukrainian' }))

      expect(await within(section()).findByRole('status')).toHaveTextContent('Saved')
      expect(asked[0]).toMatchObject({ method: 'POST', body: { search: 'bbc' } })
      expect(asked[1]).toMatchObject({ method: 'PUT', body: { languages: ['uk', 'de'] } })
      expect(await within(section()).findByRole('heading', { name: 'German: 1 of 20' })).toBeInTheDocument()
    })

    it('says that nothing could be given when the search finds nothing, and tells what the API refused', async () => {
      stubApi({
        'POST /api/admin/defaults/starter-sets/search': () => json({ candidates: [{ ...BBC_ENTRY, languages: [] }] }),
        [`PUT /api/admin/defaults/starter-sets/sources/${BBC}`]: () =>
          json({ code: 'validation_failed', message: 'x' }, 422)
      })
      await show()

      fireEvent.click(within(section()).getByRole('button', { name: 'Search' }))
      fireEvent.click(await within(section()).findByRole('button', { name: 'Save the sets of BBC Ukrainian' }))

      expect(await within(section()).findByRole('alert')).toBeInTheDocument()
    })

    it('does not offer a language whose set is full to a source that is not in it', async () => {
      const many = Array.from({ length: 20 }, (_, n) => ({
        ...DW_ENTRY,
        id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
        name: `Site ${String(n)}`,
        given: true
      }))
      ANSWERS['/admin/defaults/starter-sets'] = starterSets({ pl: many })
      stubApi({
        'POST /api/admin/defaults/starter-sets/search': () => json({ candidates: [{ ...BBC_ENTRY, languages: [] }] })
      })
      await show()

      fireEvent.click(within(section()).getByRole('button', { name: 'Search' }))
      const group = await within(section()).findByRole('group', { name: 'Sets that BBC Ukrainian stands in' })

      expect(within(group).getByRole('checkbox', { name: 'Polish' })).toBeDisabled()
      expect(within(group).getByRole('checkbox', { name: 'German' })).toBeEnabled()
    })

    it('is in Ukrainian too', async () => {
      await show('uk')

      expect(screen.getByRole('heading', { level: 3, name: 'Стартові набори джерел' })).toBeInTheDocument()
    })
  })

  it('saves the limits of a plan to that plan, and refuses an empty field, a fraction and a number too large', async () => {
    const asked = stubApi({ 'PUT /api/admin/defaults/plans/free': () => json({ changed: true }) })
    await show()
    const form = screen.getByRole('form', { name: 'Plan Free' })
    const bots = within(form).getByLabelText('Bots')
    const save = (): void => {
      fireEvent.click(within(form).getByRole('button', { name: 'Save the limits of Free' }))
    }

    for (const bad of ['', '1.5', '100001', 'many']) {
      fireEvent.change(bots, { target: { value: bad } })
      save()
      expect(within(form).getByText('A whole number from 0 to 100000.')).toBeInTheDocument()
    }
    expect(asked).toHaveLength(0)

    fireEvent.change(bots, { target: { value: '3' } })
    save()

    expect(await within(form).findByRole('status')).toHaveTextContent('Saved. The limits of Free hold from now.')
    expect(asked[0]).toMatchObject({
      method: 'PUT',
      path: '/api/admin/defaults/plans/free',
      body: { ...FREE, bots: 3 }
    })
  })

  it('shows the longest sentence of a plan as 500, and saves a number from 3 to 4000 with no unlimited', async () => {
    const asked = stubApi({ 'PUT /api/admin/defaults/plans/free': () => json({ changed: true }) })
    await show()
    const form = screen.getByRole('form', { name: 'Plan Free' })
    const sentence = within(form).getByLabelText('Longest sentence of a bot, characters')
    const save = (): void => {
      fireEvent.click(within(form).getByRole('button', { name: 'Save the limits of Free' }))
    }
    expect(sentence).toHaveValue('500')

    for (const bad of ['', '2', '4001', '1.5', 'unlimited']) {
      fireEvent.change(sentence, { target: { value: bad } })
      save()
      expect(within(form).getByText('A whole number from 3 to 4000.')).toBeInTheDocument()
    }
    expect(asked).toHaveLength(0)

    fireEvent.change(sentence, { target: { value: '4000' } })
    save()

    expect(await within(form).findByRole('status')).toBeInTheDocument()
    expect(asked[0]).toMatchObject({ method: 'PUT', body: { ...FREE, sentenceLength: 4000 } })
  })

  it('tells what the API refused when a change is not saved', async () => {
    stubApi({ 'PUT /api/admin/defaults/plans/free': () => json({ code: 'not_found', message: 'No such plan' }, 404) })
    await show()
    const form = screen.getByRole('form', { name: 'Plan Free' })

    fireEvent.click(within(form).getByRole('button', { name: 'Save the limits of Free' }))

    await waitFor(() => {
      expect(within(form).queryByRole('status')).not.toBeInTheDocument()
      expect(within(form).getByRole('alert')).toBeInTheDocument()
    })
  })
})

describe('the three sections of the page and the links out of it (I-241)', () => {
  const ALL = [PERMISSION.DefaultsManage, PERMISSION.UsersLimits, PERMISSION.DashboardView]
  const anchors = (): string[] =>
    ['new-bots', 'plans', 'presets', 'free-tests'].filter((id) => document.getElementById(id) !== null)

  it('shows every section, each by its anchor, to an admin who holds all the permissions of them', async () => {
    mockAccess.mockResolvedValue(access(ALL))
    await show()

    expect(anchors()).toEqual(['new-bots', 'plans', 'presets', 'free-tests'])
    expect(screen.getByRole('heading', { level: 2, name: 'New bots' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Plans and presets' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Free tests' })).toBeInTheDocument()
    expect(
      within(document.getElementById('new-bots') as HTMLElement).getByRole('form', { name: 'Schedule of a new bot' })
    ).toBeInTheDocument()
    expect(
      within(document.getElementById('plans') as HTMLElement).getByRole('form', { name: 'Plan Free' })
    ).toBeInTheDocument()
    expect(within(document.getElementById('presets') as HTMLElement).getByText('Number of bots: 5')).toBeInTheDocument()
    expect(
      within(document.getElementById('free-tests') as HTMLElement).getByLabelText('Test runs of a user in all')
    ).toHaveValue('3')
    expect(asked().sort()).toEqual([
      '/admin/defaults',
      '/admin/defaults/starter-sets',
      '/admin/limit-presets',
      '/admin/service'
    ])
  })

  it('takes the page to the section of its address once it has its data', async () => {
    const scroll = jest.fn()
    window.HTMLElement.prototype.scrollIntoView = scroll
    window.location.hash = '#free-tests'
    mockAccess.mockResolvedValue(access(ALL))
    await show()

    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('free-tests'))
    window.location.hash = ''
  })

  it('shows defaults.manage the schedule and the plans, and asks for nothing else, not the presets and not the test limits', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage]))
    await show()

    expect(anchors()).toEqual(['new-bots', 'plans'])
    expect(screen.queryByRole('heading', { name: 'Free tests' })).not.toBeInTheDocument()
    expect(asked().sort()).toEqual(['/admin/defaults', '/admin/defaults/starter-sets'])
  })

  it('shows defaults.manage with dashboard.view the limits of the free tests too, and a link to what they have used', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage, PERMISSION.DashboardView]))
    await show()

    expect(anchors()).toEqual(['new-bots', 'plans', 'free-tests'])
    expect(screen.getByRole('link', { name: 'the dashboard' })).toHaveAttribute('href', '/en/admin/dashboard')
    expect(asked().sort()).toEqual(['/admin/defaults', '/admin/defaults/starter-sets', '/admin/service'])
  })

  it('shows users.limits the presets alone, and asks for the presets alone', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersLimits]))
    await show()

    expect(anchors()).toEqual(['presets'])
    expect(screen.getByRole('heading', { level: 2, name: 'Plans and presets' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Schedule of a new bot' })).not.toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Plan Free' })).not.toBeInTheDocument()
    expect(asked()).toEqual(['/admin/limit-presets'])
  })

  it('ends with the settings that are kept elsewhere, each link to an admin who may open its page alone', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage]))
    await show()
    expect(screen.queryByRole('heading', { name: 'Kept on other pages' })).not.toBeInTheDocument()
    cleanup()

    mockAccess.mockResolvedValue(
      access([PERMISSION.DefaultsManage, PERMISSION.SignupManage, PERMISSION.BotsLibraryView, PERMISSION.ReadersView])
    )
    await show()
    const kept = within(screen.getByRole('heading', { name: 'Kept on other pages' }).parentElement as HTMLElement)
    expect(kept.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/en/admin/signup',
      '/en/admin/bots-library#review-settings',
      '/en/admin/bots-library#landing-lists',
      '/en/admin/readers#reader-cleanup'
    ])
    cleanup()

    mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage, PERMISSION.OutsideManage]))
    await show()
    expect(
      within(screen.getByRole('heading', { name: 'Kept on other pages' }).parentElement as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual(['/en/admin/outside-sources'])
    cleanup()

    // The service's switch of the bots' taking of new sources is on the page Search (28.8), which either of its two permissions opens
    mockAccess.mockResolvedValue(access([PERMISSION.DefaultsManage, PERMISSION.OutletsManage]))
    await show()
    const takes = within(screen.getByRole('heading', { name: 'Kept on other pages' }).parentElement as HTMLElement)
    expect(takes.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/en/admin/search#take-sources'
    ])
    expect(takes.getByRole('link', { name: 'Taking new sources' })).toBeInTheDocument()
  })

  it('names its sections in Ukrainian', async () => {
    mockAccess.mockResolvedValue(access(ALL))
    await show('uk')

    expect(screen.getByRole('heading', { level: 2, name: 'Нові боти' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Тарифи й набори' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Безкоштовні тести' })).toBeInTheDocument()
  })
})
