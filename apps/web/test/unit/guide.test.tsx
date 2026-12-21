import type { Bot, RunDetail } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import CabinetLayout from '../../src/app/[locale]/app/layout'
import RunPage from '../../src/app/[locale]/app/bots/[botId]/runs/[runId]/page'
import WelcomePage from '../../src/app/[locale]/app/welcome/page'
import { CabinetTour } from '../../src/components/guide/cabinet-tour'
import { FirstBotStep } from '../../src/components/guide/first-bot-step'
import { OnboardingNav } from '../../src/components/guide/onboarding-nav'
import { GuideCard } from '../../src/components/settings/guide-card'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockPath = jest.fn<string, []>()
const mockBots = jest.fn<Promise<{ id: string }[]>, []>()
const mockSetup = jest.fn<Promise<Bot | null>, []>()
const mockKeys = jest.fn<Promise<{ provider: string }[]>, []>()
const mockRun = jest.fn<Promise<RunDetail>, []>()

jest.mock('next/navigation', () => ({
  usePathname: () => mockPath(),
  useRouter: () => mockRouter,
  notFound: () => {
    throw new Error('NOT FOUND')
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  }
}))
jest.mock('../../src/lib/session/guards', () => ({
  requireAccount: () => Promise.resolve({ language: 'en', timeZone: 'UTC', onboardingDone: true, tourDone: false }),
  opensAdminArea: () => Promise.resolve(false)
}))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBots: () => mockBots(), readBotSetup: () => mockSetup() }))
jest.mock('../../src/lib/bots/read-runs', () => ({
  readRun: () => mockRun(),
  readRuns: () => Promise.resolve([{ id: 'r9', trigger: 'test', state: 'previewed' }])
}))
// The test mode is closed here, so the step of the first bot shows its form alone
jest.mock('../../src/lib/bots/read-test', () => ({
  readTestMode: () => Promise.resolve({ closed: true }),
  readTestRefusal: () => Promise.resolve(undefined),
  hasOwnGeminiKey: () => Promise.resolve(false)
}))
jest.mock('../../src/lib/keys/read-keys', () => ({ readKeys: () => mockKeys() }))
jest.mock('../../src/lib/limits/read-limits', () => ({
  readLimits: () => Promise.resolve({ limits: { bots: 1 } })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'Runs' }))
  }
}))

const withoutChannel: Bot = { ...richBot, configuration: { ...richBot.configuration, destinations: [] } }
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const links = (): (string | null)[] => screen.queryAllByRole('link').map((link) => link.getAttribute('href'))

beforeEach(() => {
  jest.clearAllMocks()
  mockPath.mockReturnValue('/en/app')
  mockBots.mockResolvedValue([{ id: BOT_ID }])
  mockSetup.mockResolvedValue(richBot)
  mockKeys.mockResolvedValue([{ provider: 'gemini' }])
})

// The test mode is closed to the user, so no card of a sentence stands beside the form
const closedMode = {
  residence: 'outside',
  regionRefused: false,
  ready: true,
  wider: false,
  left: 5,
  leftToday: 3,
  waiting: false,
  closed: true
} as const

describe('the onboarding', () => {
  const show = async (query: { step?: string; bot?: string }): Promise<void> => {
    renderIn(
      'en',
      await WelcomePage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve(query) })
    )
  }
  const step = (name: string): string => `/en/app/welcome?step=${name}&bot=${BOT_ID}`

  it('starts with the keys, says where the user is, and offers the next step and the way out', async () => {
    await show({ step: 'keys' })

    const steps = within(screen.getByRole('list', { name: 'Steps of the setup' })).getAllByRole('listitem')
    expect(steps.map((each) => each.textContent)).toEqual(['1. Keys', '2. Channel', '3. Post template', '4. Ready'])
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('region', { name: 'Google Gemini' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Tavily' })).toBeInTheDocument()
    expect(links()).toContain(step('channel'))
    expect(links()).not.toContain('/en/app/welcome')
    expect(screen.getByRole('button', { name: 'Skip the setup' })).toBeInTheDocument()
  })

  it('begins with a bot from a sentence or an example, and marks the setup opened', async () => {
    mockBots.mockResolvedValue([])
    const asked = stubApi({ 'POST /api/test-mode/setup-marks': () => json({ marked: true }) })
    await show({})

    expect(screen.getByRole('heading', { name: 'Your first post' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Technology' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Steps of the setup' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(asked).toContainEqual(expect.objectContaining({ body: { step: 'opened' } }))
    })
  })

  it('goes on with the bot that is there, offering its test run', async () => {
    await show({ step: 'bot' })

    expect(screen.getByRole('region', { name: 'Your bot' })).toHaveTextContent(richBot.name)
    expect(screen.getByRole('region', { name: 'Test your bot for free' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See your last test post' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/r9`
    )
    expect(screen.queryByRole('button', { name: 'Technology' })).not.toBeInTheDocument()
  })

  it.each(['channel', 'post', 'ready'])('leads from the step “%s” to making a bot when there is none', async (name) => {
    mockBots.mockResolvedValue([])
    await show({ step: name })

    expect(screen.getByRole('link', { name: 'Make a bot' })).toHaveAttribute('href', '/en/app/welcome')
  })

  it('adds a channel with the editor of the channels', async () => {
    mockSetup.mockResolvedValue(withoutChannel)
    await show({ step: 'channel', bot: BOT_ID })

    expect(screen.getByRole('region', { name: 'Before you add a channel' })).toBeInTheDocument()
    expect(screen.getByText('No channel yet. Add one below.')).toBeInTheDocument()
  })

  it('edits the look of the post only once there is a channel', async () => {
    mockSetup.mockResolvedValue(withoutChannel)
    await show({ step: 'post' })

    expect(screen.getByRole('link', { name: 'Go to the channel step' })).toHaveAttribute('href', step('channel'))
  })

  it('edits the look of the post with the editor of the template', async () => {
    await show({ step: 'post' })

    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('says that a bot with its key and channel is ready, and finishes at its page', async () => {
    stubApi({ 'PATCH /api/account': () => json({}) })
    await show({ step: 'ready' })

    expect(screen.getByRole('region', { name: 'Your bot is ready to run' })).toHaveTextContent('07:00, 16:00')
    press('Finish and open the bot')
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}`)
    })
  })

  it('says what the bot still needs, with the way to each', async () => {
    mockSetup.mockResolvedValue(withoutChannel)
    mockKeys.mockResolvedValue([])
    await show({ step: 'ready' })

    expect(screen.getByRole('region', { name: 'Almost ready' })).toBeInTheDocument()
    expect(links()).toEqual(expect.arrayContaining([step('keys'), step('channel')]))
  })

  it('is kept as done on the service when skipped, and a failure of that is told', async () => {
    let answered = refusal('validation_failed', 400)
    const asked = stubApi({ 'PATCH /api/account': () => answered })
    renderIn('en', <OnboardingNav />)

    press('Skip the setup')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(mockRouter.push).not.toHaveBeenCalled()
    answered = json({})
    press('Skip the setup')
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/en/app')
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
    expect(asked.at(-1)).toMatchObject({ body: { onboardingDone: true } })
  })

  it('fills the new bot from an example of a topic, and offers its test run', async () => {
    const asked = stubApi({ 'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201) })
    renderIn('uk', <FirstBotStep language="uk" botLimit={1} mode={closedMode} ownKey={false} />)

    press('Космос')
    expect(screen.getByRole('button', { name: 'Космос' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Назва')).toHaveValue('Новини космосу')
    press('Створити бота')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/uk/app/welcome?bot=${BOT_ID}`)
    })
    expect(asked[0]).toMatchObject({ body: { name: 'Новини космосу' } })
  })

  it('runs the test of an example’s bot at once where a test can be run', async () => {
    const asked = stubApi({
      'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201),
      [`POST /api/bots/${BOT_ID}/runs/test`]: () => json({ id: 'r1' }),
      'POST /api/test-mode/setup-marks': () => json({ marked: true })
    })
    renderIn('en', <FirstBotStep language="en" botLimit={1} mode={{ ...closedMode, closed: false }} ownKey={false} />)

    press('Space')
    press('Create the bot')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/r1`)
    })
    expect(asked).toContainEqual(expect.objectContaining({ body: { step: 'settings-accepted' } }))
  })

  it('stays on the setup where the test run does not start', async () => {
    stubApi({
      'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201),
      [`POST /api/bots/${BOT_ID}/runs/test`]: () => refusal('validation_failed', 400)
    })
    renderIn('en', <FirstBotStep language="en" botLimit={1} mode={{ ...closedMode, closed: false }} ownKey={false} />)

    press('Space')
    press('Create the bot')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/welcome?bot=${BOT_ID}`)
    })
  })
})

describe('the tour of the cabinet', () => {
  it('takes the user from page to page, and back, and is kept as done when finished', async () => {
    const asked = stubApi({ 'PATCH /api/account': () => json({}) })
    renderIn('en', <CabinetTour />)
    const tour = (): HTMLElement => screen.getByRole('region')

    expect(tour()).toHaveTextContent('Tour: 1 of 5')
    press('Next')
    expect(tour()).toHaveTextContent('Overview')
    expect(mockRouter.push).not.toHaveBeenCalled()
    press('Next')
    expect(mockRouter.push).toHaveBeenLastCalledWith('/en/app/bots')
    expect(screen.getByRole('heading', { name: 'Bots' })).toHaveFocus()
    press('Next')
    press('Back')
    expect(tour()).toHaveTextContent('Tour: 3 of 5')
    press('Next')
    press('Next')
    expect(mockRouter.push).toHaveBeenLastCalledWith('/en/app/settings')
    press('Finish the tour')

    await waitFor(() => {
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
    })
    expect(asked[0]).toMatchObject({ body: { tourDone: true } })
  })

  it('is ended at any stop', async () => {
    stubApi({ 'PATCH /api/account': () => json({}) })
    renderIn('uk', <CabinetTour />)

    press('Закрити тур')
    await waitFor(() => {
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
    })
  })

  it('keeps out of the way of the onboarding', () => {
    mockPath.mockReturnValue('/en/app/welcome')
    renderIn('en', <CabinetTour />)

    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('is shown above the pages of the cabinet while it is not done', async () => {
    const layout = await CabinetLayout({ children: <p>Page</p>, params: Promise.resolve({ locale: 'en' }) })

    expect(JSON.stringify(layout.props)).toContain('Page')
    renderIn('en', layout)
    expect(screen.getByRole('region', { name: 'A short tour of the cabinet' })).toBeInTheDocument()
  })

  it('and the onboarding are started again from the settings', async () => {
    const asked = stubApi({ 'PATCH /api/account': () => json({}) })
    renderIn('en', <GuideCard />)

    expect(screen.getByRole('link', { name: 'First bot and test post' })).toHaveAttribute('href', '/en/app/welcome')
    press('Show the tour again')
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/en/app')
    })
    expect(asked[0]).toMatchObject({ body: { tourDone: false, onboardingDone: true } })
  })
})

describe('the page of a preview with no post', () => {
  const at = '2026-12-12T09:00:00.000Z'
  const run = {
    id: 'r1',
    botId: BOT_ID,
    trigger: 'preview',
    state: 'rejected',
    botVersion: 1,
    timeWindow: { from: at, to: at },
    stages: {
      search: { state: 'done', attempts: 1 },
      writing: { state: 'done', attempts: 1 },
      publishing: { state: 'pending', attempts: 0 }
    },
    createdAt: at,
    updatedAt: at
  } as unknown as RunDetail['run']
  const topic = { topicId: 'a', name: 'A', found: 0 } as RunDetail['topics'][number]
  const show = async (state: string, found: number): Promise<void> => {
    mockRun.mockResolvedValue({
      problems: { failedSources: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] },
      run: { ...run, state: state as RunDetail['run']['state'] },
      topics: [
        {
          ...topic,
          found,
          sameLinks: 0,
          outOfScope: 0,
          excluded: 0,
          unjudged: 0,
          kept: 0,
          sameEvents: 0,
          taken: 0,
          byGroup: [],
          bySource: []
        }
      ],
      kept: [],
      posts: []
    })
    renderIn('en', await RunPage({ params: Promise.resolve({ locale: 'en', botId: BOT_ID, runId: 'r1' }) }))
  }

  it('says that nothing was found in the time it looked at, and what to change', async () => {
    await show('rejected', 0)

    expect(screen.getByText(/looks at what a run started now would look at/)).toBeInTheDocument()
    expect(screen.getByText('No source found anything in that time.')).toBeInTheDocument()
    expect(links()).toEqual(
      expect.arrayContaining(['search', 'sources', 'schedule'].map((editor) => `/en/app/bots/${BOT_ID}/${editor}`))
    )
  })

  it('says that what was found made no post', async () => {
    await show('rejected', 3)

    expect(screen.getByText(/The sources found 3 items, but none made a post/)).toBeInTheDocument()
  })

  it('says that a bot with no channel has no post to show', async () => {
    mockSetup.mockResolvedValue(withoutChannel)
    await show('previewed', 3)

    expect(screen.getByRole('link', { name: 'Add a channel' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/channels`
    )
  })

  it('says that the model wrote no post in the bot’s language', async () => {
    await show('previewed', 3)

    expect(screen.getByText(/No post could be written/)).toBeInTheDocument()
  })

  it('says only that there is no post while the run is unfinished', async () => {
    await show('writing', 3)

    expect(screen.getByText('This run wrote no post.')).toBeInTheDocument()
  })
})
