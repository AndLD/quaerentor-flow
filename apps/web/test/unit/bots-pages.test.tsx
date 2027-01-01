import type { Account, Run, Usage } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import ChannelsPage from '../../src/app/[locale]/app/bots/[botId]/channels/page'
import BotPage from '../../src/app/[locale]/app/bots/[botId]/page'
import PostTemplatePage from '../../src/app/[locale]/app/bots/[botId]/post/page'
import LibraryPage from '../../src/app/[locale]/app/bots/[botId]/library/page'
import SchedulePage from '../../src/app/[locale]/app/bots/[botId]/schedule/page'
import FixedItemsPage from '../../src/app/[locale]/app/bots/[botId]/items/page'
import SearchCriteriaPage from '../../src/app/[locale]/app/bots/[botId]/search/page'
import SourcesPage from '../../src/app/[locale]/app/bots/[botId]/sources/page'
import DraftPage from '../../src/app/[locale]/app/bots/[botId]/draft/page'
import BotsPage from '../../src/app/[locale]/app/bots/page'
import { richBot } from './bot-fixture'
import { publicBot, publicRuns } from './public-bot-fixture'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockBots = jest.fn()
const mockBot = jest.fn()
const mockSetup = jest.fn()
const mockLimits = jest.fn<Promise<Usage>, []>()
const mockSources = jest.fn()
const mockAutomatic = jest.fn()
const mockTakes = jest.fn()

const mockFacts = jest.fn<Promise<unknown>, []>()
const mockStanding = jest.fn()
const mockSharing = jest.fn()
jest.mock('../../src/lib/bots/read-standing', () => ({
  ...jest.requireActual<object>('../../src/lib/bots/read-standing'),
  readStanding: () => mockStanding() as unknown,
  readSharing: () => mockSharing() as unknown,
  readMyInvitations: () => Promise.resolve([])
}))
jest.mock('../../src/lib/bots/read-gifts', () => ({
  readBotGifts: () => Promise.resolve([]),
  readBotTelegramBots: () => Promise.resolve([])
}))
const mockReaders = jest.fn()
jest.mock('../../src/lib/bots/read-readers', () => ({ readBotReaders: () => mockReaders() as unknown }))
jest.mock('../../src/lib/guide/read-facts', () => ({ readGuideFacts: () => mockFacts() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/bots/read-bots', () => ({
  readBots: () => mockBots() as unknown,
  readBot: () => mockBot() as unknown,
  readBotOrUnreadable: () => mockBot() as unknown,
  readBotSetup: () => mockSetup() as unknown,
  readRequestSecrets: () => Promise.resolve([]),
  hasKeyOf: () => Promise.resolve(false)
}))
const mockDraft = jest.fn()
jest.mock('../../src/lib/bots/read-draft', () => ({ readBotDraft: () => mockDraft() as unknown }))
jest.mock('../../src/lib/bots/read-library', () => ({
  readBotSources: () => mockSources() as unknown,
  readAutomaticSources: () => mockAutomatic() as unknown,
  readBotsTakeSources: () => mockTakes() as unknown,
  readLibrary: () => Promise.resolve([])
}))
const mockProfile = jest.fn()
const mockPreview = jest.fn()
jest.mock('../../src/lib/bots/library/read-profile', () => ({
  readBotProfile: () => mockProfile() as unknown,
  readBotPreview: () => mockPreview() as unknown,
  readTagSuggestions: () => Promise.resolve(['news', 'sport'])
}))
jest.mock('../../src/lib/limits/read-limits', () => ({ readLimits: () => mockLimits() }))
jest.mock('../../src/lib/bots/read-test', () => ({
  readTestMode: () => Promise.resolve(null),
  readTestPost: () => Promise.resolve(null),
  // The user has a key of their own, and the bot a channel: the page offers no test run
  hasOwnGeminiKey: () => Promise.resolve(true),
  readIdeaAllowance: () =>
    Promise.resolve({ most: 10, left: 10, resetsAt: null, serviceUsedUp: false, readAt: '2026-12-29T10:00:00.000Z' })
}))
const mockHistoryOpen = jest.fn<boolean, []>()

jest.mock('../../src/lib/bots/history-access', () => ({ historyOpenToUsers: () => mockHistoryOpen() }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const NO_SEARCH = Promise.resolve({})
const PREVIEW = { bot: publicBot(), runs: publicRuns }
const PROFILE = {
  botId: '00000000-0000-4000-8000-0000000000b1',
  published: false,
  publishedAt: null,
  anonymous: false,
  description: '',
  image: null,
  coverImage: null,
  coverColor: null,
  review: 'none',
  reviewReason: null,
  blockedReason: null,
  blocked: false,
  mayPublish: true,
  mayPublishReason: null,
  public: false,
  blockedBy: null,
  authorName: 'Ann',
  imagesAvailable: true,
  channels: []
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const ann = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: 'Ann',
  avatarUrl: null,
  language: 'uk',
  timeZone: 'UTC',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
} as Account
const usage: Usage = {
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
  runsUsed: 0,
  runsLeft: 2
}
const active = {
  id: BOT_ID,
  name: 'News',
  state: 'active',
  version: 1,
  updatedAt: '2026-12-12T10:00:00.000Z',
  nextRunAt: '2026-12-13T09:00:00.000Z'
}
const paused = { ...active, state: 'paused', pauseReason: 'failures', nextRunAt: undefined }
const run = { id: 'r1', botId: BOT_ID, state: 'published', updatedAt: '2026-12-12T09:05:00.000Z' } as Run

const params = (locale: string, botId = BOT_ID): Promise<{ locale: string; botId: string }> =>
  Promise.resolve({ locale, botId })

const OWNER = { access: 'owner', ownerName: 'Ann', guests: 0, lastSaved: null }
const SAVED = { by: 'user', label: 'b***@e***.com', mine: false, version: 3, at: '2026-12-27T10:00:00.000Z' }
const standingOf = (access: string): Record<string, unknown> => ({ ...OWNER, access, lastSaved: SAVED })

beforeEach(() => {
  mockReaders.mockResolvedValue(null)
  mockStanding.mockResolvedValue(OWNER)
  mockSharing.mockResolvedValue({ shared: [], guestCounts: {} })
  mockHistoryOpen.mockReturnValue(false)
  mockFacts.mockResolvedValue({
    geminiKey: false,
    telegramBot: false,
    channel: false,
    digest: false,
    postSent: false,
    switchedOn: false
  })
  mockSession.mockResolvedValue(ann)
  mockLimits.mockResolvedValue(usage)
  mockBots.mockResolvedValue([active])
  mockSources.mockResolvedValue([])
  mockAutomatic.mockResolvedValue({ changes: [] })
  mockTakes.mockResolvedValue(true)
  mockDraft.mockResolvedValue(null)
  mockBot.mockResolvedValue({
    bot: { ...active, configuration: richBot.configuration, tokens: [], createdAt: active.updatedAt },
    lastRun: run,
    runs: [run]
  })
})

describe('the bots page', () => {
  it.each([
    ['en', 'Bots', 'Your bots', 'Bots used: 1 of 1', 'Active', 'Dec 13, 2026, 9:00 AM GMT+0', 'New bot'],
    ['uk', 'Боти', 'Ваші боти', 'Використано ботів: 1 із 1', 'Працює', '13 груд. 2026 р., 09:00 GMT+0', 'Новий бот']
  ] as const)(
    'lists the bots with their state and next run, and the form of a new one in %s',
    async (locale, title, list, used, state, next, form) => {
      renderIn(locale, await BotsPage({ params: Promise.resolve({ locale }) }))

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      const region = screen.getByRole('region', { name: list })
      expect(within(region).getByText(used)).toBeInTheDocument()
      expect(within(region).getByRole('link', { name: 'News' })).toHaveAttribute(
        'href',
        `/${locale}/app/bots/${BOT_ID}`
      )
      expect(within(region).getByText(state)).toBeInTheDocument()
      expect(within(region).getByText(next)).toBeInTheDocument()
      expect(screen.getByRole('region', { name: form })).toBeInTheDocument()
    }
  )

  it('says how many bots there are and no limit where the bots are unlimited', async () => {
    mockLimits.mockResolvedValue({ ...usage, limits: { ...usage.limits, bots: 'unlimited' } })
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByText('Bots used: 1, no limit')).toBeInTheDocument()
  })

  it('says there are no bots, and shows a paused bot with who paused it and no next run', async () => {
    mockBots.mockResolvedValue([])
    const { unmount } = renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByText('You have no bots yet. Make the first one below.')).toBeInTheDocument()
    unmount()

    mockBots.mockResolvedValue([paused])
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByText('Paused after its scheduled runs kept failing')).toBeInTheDocument()
    expect(screen.getByText('None while it is paused')).toBeInTheDocument()
  })
})

describe('a bot whose stored settings the service cannot read (I-179)', () => {
  const unreadable = { ...active, id: '00000000-0000-4000-8000-0000000000b9', name: 'Old bot', unreadable: true }

  it.each([
    ['en', 'Its settings cannot be read now, so it does not run. Nothing is lost.'],
    ['uk', 'Його налаштування зараз не вдається прочитати, тому він не працює. Нічого не втрачено.']
  ] as const)('is listed with its link and a word instead of its state, in %s', async (locale, words) => {
    mockBots.mockResolvedValue([active, unreadable])
    renderIn(locale, await BotsPage({ params: Promise.resolve({ locale }) }))

    expect(screen.getByRole('link', { name: 'Old bot' })).toHaveAttribute(
      'href',
      `/${locale}/app/bots/${unreadable.id}`
    )
    expect(screen.getByText(words)).toBeInTheDocument()
    expect(screen.getAllByText(locale === 'en' ? 'Active' : 'Працює')).toHaveLength(1)
  })

  it.each([
    ['en', 'Bot settings cannot be read', 'All bots'],
    ['uk', 'Налаштування бота не вдається прочитати', 'Усі боти']
  ] as const)('has a page that says so, and that nothing is lost, in %s', async (locale, title, back) => {
    mockBot.mockResolvedValue('unreadable')
    renderIn(locale, await BotPage({ params: params(locale) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}/app/bots`)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe("a bot's page", () => {
  it.each([
    ['en', 'Published', 'All bots'],
    ['uk', 'Опубліковано', 'Усі боти']
  ] as const)('shows its state, its next run, its last result and its actions in %s', async (locale, result, back) => {
    renderIn(locale, await BotPage({ params: params(locale) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}/app/bots`)
    expect(screen.getByText(result)).toBeInTheDocument()
    expect(screen.getAllByRole('region')).toHaveLength(6)
  })

  it('has no link to the versions of its settings while the history is closed to users, and underlines the link to its runs at rest (I-222)', async () => {
    renderIn('en', await BotPage({ params: params('en') }))

    expect(screen.queryByRole('link', { name: 'Versions of the settings' })).not.toBeInTheDocument()
    const runs = screen.getByRole('link', { name: 'Runs and posts' })
    expect(runs).toHaveAttribute('href', `/en/app/bots/${BOT_ID}/runs`)
    expect(runs).toHaveClass('underline')
  })

  it('links the versions of its settings, underlined, when the history is open to users (I-222)', async () => {
    mockHistoryOpen.mockReturnValue(true)
    renderIn('en', await BotPage({ params: params('en') }))

    const versions = screen.getByRole('link', { name: 'Versions of the settings' })
    expect(versions).toHaveAttribute('href', `/en/app/bots/${BOT_ID}/versions`)
    expect(versions).toHaveClass('underline')
  })

  it('says that no channel is live, and that no run is next, with the way to the channels (task 21.14)', async () => {
    const [main] = richBot.configuration.destinations
    const off = { ...main, mode: 'off' as const }
    mockBot.mockResolvedValue({
      bot: {
        ...active,
        nextRunAt: undefined,
        configuration: { ...richBot.configuration, destinations: [off] },
        tokens: [],
        createdAt: active.updatedAt
      },
      lastRun: run,
      runs: [run]
    })
    renderIn('en', await BotPage({ params: params('en') }))

    expect(screen.getByText('None while no channel is live')).toBeInTheDocument()
    expect(screen.getByText(/None of this bot’s channels is live/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change that on the channels page' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/channels`
    )
  })

  it('says which steps to real work are left on a bot that is on its way there (task 21.6)', async () => {
    mockFacts.mockResolvedValue({
      geminiKey: true,
      telegramBot: true,
      channel: true,
      digest: false,
      postSent: false,
      switchedOn: true
    })
    renderIn('en', await BotPage({ params: params('en') }))

    const left = screen.getByRole('region', { name: 'Steps to real work left' })
    expect(
      within(left)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Post'])
  })

  it('says no run yet, and asks for the error page when the visitor has no such bot', async () => {
    mockBot.mockResolvedValue({ bot: { ...active, configuration: richBot.configuration }, lastRun: null, runs: [] })
    renderIn('en', await BotPage({ params: params('en') }))
    expect(screen.getByText('No runs yet')).toBeInTheDocument()

    mockBot.mockResolvedValue(null)
    await expect(BotPage({ params: params('en') })).rejects.toThrow('NOT FOUND')
  })
})

const at = '2026-12-23T10:00:00.000Z'
const trains = { id: 'trains', name: 'Trains', parts: [], fixedItems: [] }
const withTrains = {
  ...richBot.configuration,
  topics: [...richBot.configuration.topics, trains],
  include: [...richBot.configuration.include, { topicId: 'trains', words: ['train'], queries: ['trains'] }]
}
const drafted = (overrides: { baseVersion?: number; liveVersion?: number } = {}): unknown => ({
  draft: {
    revision: 2,
    baseVersion: overrides.baseVersion ?? richBot.version,
    configuration: withTrains,
    createdAt: at,
    updatedAt: at
  },
  live: {
    version: overrides.liveVersion ?? richBot.version,
    configuration:
      overrides.liveVersion === undefined ? richBot.configuration : { ...richBot.configuration, itemLimit: 9 }
  },
  base: richBot.configuration
})

describe("a bot's draft (task 21.15)", () => {
  it.each([
    ['en', 'Draft of the settings', 'What differs, publish or discard'],
    ['uk', 'Чернетка налаштувань', 'Що відрізняється, опублікувати чи скасувати']
  ] as const)("is told on the bot's page, with the way to it, in %s", async (locale, title, link) => {
    mockDraft.mockResolvedValue(drafted())
    renderIn(locale, await BotPage({ params: params(locale) }))

    expect(screen.getByRole('region', { name: title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: link })).toHaveAttribute('href', `/${locale}/app/bots/${BOT_ID}/draft`)
  })

  it('is not told on the page of a bot that has none', async () => {
    mockDraft.mockResolvedValue({ draft: null, live: { version: 3, configuration: richBot.configuration }, base: null })
    renderIn('en', await BotPage({ params: params('en') }))

    expect(screen.queryByText('Draft of the settings')).not.toBeInTheDocument()
  })

  it('lists what it changes in plain words, with the buttons to publish and discard it', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockDraft.mockResolvedValue(drafted())
    renderIn('en', await DraftPage({ params: params('en') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Draft of News')
    expect(screen.getByRole('list', { name: 'What the draft changes' })).toHaveTextContent('+ topic Trains')
    expect(screen.queryByText('The live settings were saved meanwhile')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish the draft' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Discard the draft' })).toBeInTheDocument()
  })

  it('shows what the live settings gained meanwhile, and says that publishing writes over it', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockDraft.mockResolvedValue(drafted({ liveVersion: richBot.version + 1 }))
    renderIn('uk', await DraftPage({ params: params('uk') }))

    expect(screen.getByRole('list', { name: 'Робочі налаштування змінилися тим часом' })).toHaveTextContent(
      'Новин у дописі: 30 → 9'
    )
    expect(screen.getByRole('button', { name: 'Опублікувати поверх робочих змін' })).toBeInTheDocument()
  })

  it('says that the bot has none, and is not found for a bot the visitor has not', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockDraft.mockResolvedValue({ draft: null, live: { version: 3, configuration: richBot.configuration }, base: null })
    renderIn('en', await DraftPage({ params: params('en') }))
    expect(screen.getByText(/This bot has no draft/)).toBeInTheDocument()

    mockDraft.mockResolvedValue(null)
    await expect(DraftPage({ params: params('en') })).rejects.toThrow('NOT FOUND')
  })

  it('is shown by the editors of a bot instead of its live settings, and the live ones by ?live', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockDraft.mockResolvedValue(drafted())
    const { unmount } = renderIn('en', await SearchCriteriaPage({ params: params('en'), searchParams: NO_SEARCH }))
    expect(screen.getByTestId('draft-banner')).toHaveTextContent('You are editing the draft')
    expect(screen.getByDisplayValue('Trains')).toBeInTheDocument()
    unmount()

    renderIn('en', await SearchCriteriaPage({ params: params('en'), searchParams: Promise.resolve({ live: '1' }) }))
    expect(screen.getByTestId('draft-banner')).toHaveTextContent('You see the live settings')
    expect(screen.queryByDisplayValue('Trains')).not.toBeInTheDocument()
  })
})

describe("the editors of a bot's configuration", () => {
  it.each([
    ['en', ChannelsPage, 'channels', 'Publishing channels', 'Back to News'],
    ['uk', ChannelsPage, 'channels', 'Канали публікації', 'Назад до «News»'],
    ['en', SearchCriteriaPage, 'search', 'Search criteria', 'Back to News'],
    ['en', FixedItemsPage, 'items', 'Fixed items', 'Back to News'],
    ['en', SourcesPage, 'sources', 'Sources', 'Back to News'],
    ['uk', SourcesPage, 'sources', 'Джерела', 'Назад до «News»'],
    ['uk', FixedItemsPage, 'items', 'Сталі рядки', 'Назад до «News»'],
    ['uk', SearchCriteriaPage, 'search', 'Критерії пошуку', 'Назад до «News»'],
    ['en', PostTemplatePage, 'post', 'Post design', 'Back to News'],
    ['uk', PostTemplatePage, 'post', 'Дизайн дописів', 'Назад до «News»'],
    ['en', SchedulePage, 'schedule', 'Search schedule', 'Back to News'],
    ['uk', SchedulePage, 'schedule', 'Розклад пошуку', 'Назад до «News»'],
    ['en', LibraryPage, 'library', 'Bots library', 'Back to News'],
    ['uk', LibraryPage, 'library', 'Бібліотека ботів', 'Назад до «News»'],
    ['ru', LibraryPage, 'library', 'Библиотека ботов', 'Назад к «News»']
  ] as const)(
    "are reached from the bot's page, and lead back to it, in %s",
    async (locale, Page, path, title, back) => {
      const { unmount } = renderIn(locale, await BotPage({ params: params(locale) }))
      expect(screen.getByRole('link', { name: title })).toHaveAttribute('href', `/${locale}/app/bots/${BOT_ID}/${path}`)
      unmount()

      mockSetup.mockResolvedValue(richBot)
      mockProfile.mockResolvedValue({ ...PROFILE })
      mockPreview.mockResolvedValue(PREVIEW)
      renderIn(locale, await Page({ params: params(locale), searchParams: NO_SEARCH }))

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}/app/bots/${BOT_ID}`)
    }
  )

  it.each([ChannelsPage, FixedItemsPage, SearchCriteriaPage, SourcesPage, PostTemplatePage, SchedulePage, LibraryPage])(
    'are not found for a bot the visitor has not',
    async (Page) => {
      mockSetup.mockResolvedValue(null)
      mockProfile.mockResolvedValue(null)
      mockPreview.mockResolvedValue(null)

      await expect(Page({ params: params('en'), searchParams: NO_SEARCH })).rejects.toThrow('NOT FOUND')
    }
  )

  it('has the library page not found for a bot whose profile is not the visitor’s, and shows the tags and the profile for one that is', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockProfile.mockResolvedValue(null)
    mockPreview.mockResolvedValue(null)
    await expect(LibraryPage({ params: params('en'), searchParams: NO_SEARCH })).rejects.toThrow('NOT FOUND')

    mockProfile.mockResolvedValue({ ...PROFILE })
    mockPreview.mockResolvedValue(PREVIEW)
    renderIn('en', await LibraryPage({ params: params('en'), searchParams: NO_SEARCH }))

    expect(screen.getByRole('heading', { name: 'Tags' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ news' })).toBeInTheDocument()
    expect(screen.getByLabelText('Publish to the bots library')).not.toBeChecked()
    expect(screen.getByRole('heading', { name: 'Public profile' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Preview' })).toBeInTheDocument()
    expect(screen.getByTestId('preview-card')).toHaveTextContent('Kyiv news')
  })

  it('tell on the page of the sources which sites the service added by itself, and say nothing of it where it added none (I-202)', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockProfile.mockResolvedValue(null)
    const { unmount } = renderIn('en', await SourcesPage({ params: params('en'), searchParams: NO_SEARCH }))
    expect(screen.queryByTestId('automatic-sources')).toBeNull()
    unmount()

    mockAutomatic.mockResolvedValue({
      changes: [
        {
          version: 2,
          at: '2026-12-25T10:00:00.000Z',
          added: [{ kind: 'outlet', address: 'found.example', runId: null }],
          removed: []
        }
      ]
    })
    renderIn('en', await SourcesPage({ params: params('en'), searchParams: NO_SEARCH }))

    expect(screen.getByRole('heading', { name: 'Sources added automatically' })).toBeInTheDocument()
    expect(screen.getByTestId('automatic-sources')).toHaveTextContent('Site added: found.example')
  })

  it("offer the bot's checkbox of new sources, and say on it when the service's switch is off, then it cannot be changed (28.8)", async () => {
    mockSetup.mockResolvedValue(richBot)
    mockProfile.mockResolvedValue(null)
    const { unmount } = renderIn('en', await SourcesPage({ params: params('en'), searchParams: NO_SEARCH }))
    expect(screen.getByLabelText('Add new sources by itself')).toBeEnabled()
    expect(screen.queryByTestId('service-off')).toBeNull()
    unmount()

    mockTakes.mockResolvedValue(false)
    renderIn('en', await SourcesPage({ params: params('en'), searchParams: NO_SEARCH }))
    expect(screen.getByLabelText('Add new sources by itself')).toBeDisabled()
    expect(screen.getByTestId('service-off')).toBeInTheDocument()
  })

  it('are not found when the sources of the bot are not', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockSources.mockResolvedValue(null)

    await expect(SourcesPage({ params: params('en'), searchParams: NO_SEARCH })).rejects.toThrow('NOT FOUND')
  })
})

describe('the pages of a bot that another user shared (task 22.4)', () => {
  const sharedPages = [
    ChannelsPage,
    FixedItemsPage,
    SearchCriteriaPage,
    SourcesPage,
    PostTemplatePage,
    SchedulePage,
    LibraryPage
  ]

  it('shows the owner their guests and who saved last, with the window to share, and a guest neither', async () => {
    mockStanding.mockResolvedValue({ ...standingOf('owner'), guests: 2 })
    const { unmount } = renderIn('en', await BotPage({ params: params('en') }))
    expect(screen.getByTestId('guest-count')).toHaveTextContent('Shared with 2 people.')
    expect(screen.getByTestId('saved-by')).toHaveTextContent('saved by b***@e***.com')
    expect(screen.queryByTestId('standing-note')).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete the bot' })).toBeInTheDocument()
    unmount()

    mockStanding.mockResolvedValue(standingOf('editor'))
    mockFacts.mockClear()
    renderIn('en', await BotPage({ params: params('en') }))
    expect(screen.getByTestId('standing-note')).toHaveTextContent('A bot of Ann')
    expect(screen.queryByTestId('share-open')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete the bot' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Leave the bot' })).toBeInTheDocument()
    // An editor runs the bot and renames it; the keys are not among the places they set up
    expect(screen.getByRole('button', { name: 'Run now' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Rename/u })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'API keys' })).toBeNull()
    expect(mockFacts).not.toHaveBeenCalled()
    expect(mockDraft).toHaveBeenCalled()
  })

  it('shows a viewer the bot with nothing to press, no draft, and the name as text', async () => {
    mockStanding.mockResolvedValue(standingOf('viewer'))
    mockDraft.mockClear()

    renderIn('en', await BotPage({ params: params('en') }))

    expect(screen.getByTestId('standing-note')).toHaveTextContent('You can see its settings')
    expect(screen.queryByRole('button', { name: 'Run now' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Rename/u })).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('News')
    expect(mockDraft).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Search criteria' })).toBeInTheDocument()
  })

  it('has no page of a bot that the visitor is nothing to', async () => {
    mockStanding.mockResolvedValue(null)

    await expect(BotPage({ params: params('en') })).rejects.toThrow('NOT FOUND')
    await expect(ChannelsPage({ params: params('en') })).rejects.toThrow('NOT FOUND')
    await expect(DraftPage({ params: params('en') })).rejects.toThrow('NOT FOUND')
    for (const Page of sharedPages.slice(1)) {
      await expect(Page({ params: params('en'), searchParams: NO_SEARCH })).rejects.toThrow('NOT FOUND')
    }
  })

  it('warns the owner who may have readers of the language of the post, with the languages of those who get the posts, and no one else', async () => {
    mockSetup.mockResolvedValue(richBot)
    const reader = (state: string, language: string): object => ({ state, language })
    mockReaders.mockResolvedValue({
      language: 'en',
      readers: [reader('active', 'en'), reader('stopped', 'en'), reader('active', 'uk')],
      more: false,
      links: []
    })
    renderIn('en', await PostTemplatePage({ params: params('en'), searchParams: NO_SEARCH }))
    // The bot writes in Ukrainian: one of the two readers who get the posts speaks English, and the stopped one is not counted
    expect(screen.getByTestId('readers-language-warning')).toHaveTextContent('1 reader of this bot speaks')
  })

  it.each(['viewer', 'editor'])('shows the channels to %s without a form, with the reason', async (access) => {
    mockStanding.mockResolvedValue(standingOf(access))
    mockSetup.mockResolvedValue(richBot)

    renderIn('en', await ChannelsPage({ params: params('en') }))

    expect(
      screen.getByText(
        'Where the bot posts, and the token it posts with, are changed by its owner and its managers alone.'
      )
    ).toBeInTheDocument()
    expect(screen.getByTestId('standing-note')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add a channel/u })).toBeNull()
  })

  it('gives a manager the bot as its owner has it but for sharing and deleting it, with the keys among the places to set up', async () => {
    mockStanding.mockResolvedValue({ ...standingOf('manager'), guests: 3 })

    renderIn('en', await BotPage({ params: params('en') }))

    expect(screen.getByTestId('standing-note')).toHaveTextContent('You manage it as Ann does')
    expect(screen.queryByTestId('share-open')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete the bot' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Leave the bot' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'API keys' })).toBeInTheDocument()
  })

  it('gives a manager the forms of the channels, with what they give staying with the bot, and no digest', async () => {
    mockStanding.mockResolvedValue(standingOf('manager'))
    mockSetup.mockResolvedValue(richBot)

    renderIn('en', await ChannelsPage({ params: params('en') }))

    expect(screen.getByTestId('manager-gives')).toBeInTheDocument()
    expect(screen.getByTestId('standing-note')).toHaveTextContent('You manage it as Ann does')
    expect(screen.getByRole('button', { name: /Add a channel/u })).toBeInTheDocument()
    expect(screen.queryByText('Personal digest')).toBeNull()
  })

  it('gives a manager the public page of the bot, under the owner’s name, with the owner’s profile', async () => {
    mockStanding.mockResolvedValue(standingOf('manager'))
    mockSetup.mockResolvedValue(richBot)
    mockProfile.mockResolvedValue({ ...PROFILE })
    mockPreview.mockResolvedValue(PREVIEW)

    renderIn('en', await LibraryPage({ params: params('en'), searchParams: NO_SEARCH }))

    expect(screen.getByTestId('manager-publish')).toBeInTheDocument()
    expect(screen.queryByTestId('library-owner-only')).toBeNull()
  })

  it('has the draft page for those who edit, and none for a viewer', async () => {
    mockSetup.mockResolvedValue(richBot)
    mockStanding.mockResolvedValue(standingOf('viewer'))
    await expect(DraftPage({ params: params('en') })).rejects.toThrow('NOT FOUND')

    mockStanding.mockResolvedValue(standingOf('editor'))
    mockDraft.mockResolvedValue({ draft: null, live: { version: 1, configuration: richBot.configuration }, base: null })
    renderIn('en', await DraftPage({ params: params('en') }))
    expect(screen.getByTestId('standing-note')).toBeInTheDocument()
  })

  it.each(['viewer', 'editor'])(
    'shows the bots library page to %s with the tags, and says the public page is the owner’s',
    async (access) => {
      mockStanding.mockResolvedValue(standingOf(access))
      mockSetup.mockResolvedValue(richBot)
      mockProfile.mockClear()

      renderIn('en', await LibraryPage({ params: params('en'), searchParams: NO_SEARCH }))

      expect(screen.getByTestId('library-owner-only')).toBeInTheDocument()
      expect(mockProfile).not.toHaveBeenCalled()
    }
  )

  it.each(sharedPages.filter((Page) => ![ChannelsPage, LibraryPage].includes(Page)))(
    'opens an editor page to a viewer as the same page, read as text',
    async (Page) => {
      mockStanding.mockResolvedValue(standingOf('viewer'))
      mockSetup.mockResolvedValue(richBot)
      mockProfile.mockClear()

      renderIn('en', await Page({ params: params('en'), searchParams: NO_SEARCH }))

      expect(screen.getByTestId('standing-note')).toBeInTheDocument()
      expect(document.querySelector('[data-readonly-area]')).not.toBeNull()
      expect(mockProfile).not.toHaveBeenCalled()
    }
  )

  it('lists beside the bots how many guests each has, and what is shared with the visitor', async () => {
    mockSharing.mockResolvedValue({
      shared: [
        {
          id: '00000000-0000-4000-8000-0000000000b2',
          name: 'Theirs',
          state: 'active',
          version: 1,
          updatedAt: active.updatedAt,
          access: 'viewer',
          ownerName: 'Bea'
        }
      ],
      guestCounts: { [BOT_ID]: 3 }
    })

    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByTestId('shared-with-count')).toHaveTextContent('Shared with 3 people')
    expect(screen.getByTestId('shared-bots')).toHaveTextContent('Theirs')
  })

  it('says why the visitor was brought to the list', async () => {
    renderIn(
      'en',
      await BotsPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({ ended: '1' }) })
    )
    expect(screen.getByTestId('ended-notice')).toHaveTextContent('Your access to a bot has ended')
  })

  it('says the visitor left a bot', async () => {
    renderIn(
      'en',
      await BotsPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({ left: '1' }) })
    )
    expect(screen.getByTestId('ended-notice')).toHaveTextContent('You left the bot')
  })
})
