import type {
  Account,
  AdminBot,
  AdminBotDetail,
  OwnAccess,
  Permission,
  Run,
  RunDetail,
  RunToClear
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import BotsPage from '../../src/app/[locale]/admin/bots/page'
import BotPage from '../../src/app/[locale]/admin/bots/[botId]/page'
import AdminRunPage from '../../src/app/[locale]/admin/bots/[botId]/runs/[runId]/page'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockPush = jest.fn()
const mockRefresh = jest.fn()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      GET: (path: string) =>
        path.endsWith('/sources')
          ? Promise.resolve({
              data: { sources: [{ id: 'tavily', kind: 'tavily', enabled: true, feeds: 0 }] },
              response: { status: 200 }
            })
          : mockGet(path),
      POST: (path: string, init: unknown) => mockPost(path, init)
    })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'Runs' }))
  }
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/bots',
  useRouter: () => ({ push: mockPush, replace: jest.fn(), refresh: mockRefresh, prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  // A zone that is not UTC, by the old name a browser may still give: the times of the runs must be shown in it
  timeZone: 'Europe/Kiev'
} as Account
const BOT = '00000000-0000-4000-8000-000000000001'
const OWNER = '00000000-0000-4000-8000-000000000002'
const RUN = '00000000-0000-4000-8000-000000000003'
const at = '2026-12-17T10:00:00.000Z'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: OWNER, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const bot = (rest: Partial<AdminBot> = {}): AdminBot => ({
  id: BOT,
  name: 'Energy news',
  state: 'active',
  version: 2,
  updatedAt: at,
  createdAt: at,
  runnerGroup: 'default',
  owner: { id: OWNER, email: 'ann@example.com' },
  ...rest
})
const stage = { state: 'done', attempts: 1 } as const
const run = (rest: Partial<Run> = {}): Run => ({
  id: RUN,
  botId: BOT,
  trigger: 'manual',
  state: 'published',
  botVersion: 2,
  stages: { search: stage, writing: stage, publishing: stage },
  createdAt: at,
  updatedAt: at,
  ...rest
})
const configuration = {
  topics: [{ id: 'energy', name: 'Energy', parts: [], fixedItems: [] }],
  destinations: [{ id: 'main', channel: '@energy_channel' }],
  schedule: { times: ['09:00', '18:00'] },
  timeZone: 'Europe/Kyiv',
  tags: ['news', 'sport'],
  itemLimit: 30
}
const detail = (rest: Partial<AdminBot> = {}, settings: object = {}): AdminBotDetail =>
  ({ bot: bot(rest), configuration: { ...configuration, ...settings } }) as unknown as AdminBotDetail
const report = (rest: Partial<Run> = {}): RunDetail => ({
  run: run(rest),
  topics: [],
  kept: [],
  problems: { failedSources: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] },
  posts: [
    {
      destinationId: 'main',
      channel: '@energy_channel',
      state: 'delivered',
      error: 'the post could not be cleared: refused',
      messages: [
        { kind: 'text', body: 'a', sent: true, unknown: false },
        { kind: 'text', body: 'b', sent: false, unknown: false }
      ]
    }
  ]
})
const toClear: RunToClear = {
  runId: RUN,
  state: 'published',
  trigger: 'manual',
  createdAt: at,
  isNewest: true,
  posts: [{ destinationId: 'main', channel: '@energy_channel', state: 'delivered', messages: 2 }],
  candidates: 12,
  items: 3,
  outlets: { goes: ['gone.example'], stays: [] }
}
const params = (): Promise<{ locale: string; botId: string }> => Promise.resolve({ locale: 'en', botId: BOT })
const runParams = (): Promise<{ locale: string; botId: string; runId: string }> =>
  Promise.resolve({ locale: 'en', botId: BOT, runId: RUN })
const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const ALL: readonly Permission[] = [
  PERMISSION.BotsView,
  PERMISSION.BotsManage,
  PERMISSION.RunsView,
  PERMISSION.RunsManage
]

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access(ALL))
  mockPost.mockResolvedValue({ data: { bots: [bot()], next: null }, response: { status: 200 } })
  mockGet.mockImplementation((path: string) =>
    Promise.resolve(
      path.endsWith('/runs')
        ? {
            data: { runs: [run({ state: 'failed' }), run({ id: OWNER, skipReason: 'limit', state: 'skipped' })] },
            response: { status: 200 }
          }
        : path.includes('/runs/')
          ? { data: report(), response: { status: 200 } }
          : { data: detail(), response: { status: 200 } }
    )
  )
  mockPush.mockClear()
  mockRefresh.mockClear()
})

describe('the bots page', () => {
  it('writes the day a bot was made in the admin’s zone: 23:30 UTC is the next day in Kyiv (I-132)', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    mockPost.mockResolvedValue({
      data: { bots: [bot({ createdAt: '2026-12-17T23:30:00.000Z' })], next: null },
      response: { status: 200 }
    })
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))

    expect(screen.getByText('Dec 18, 2026')).toBeInTheDocument()
  })

  it('does not exist without bots.view, and lists the bots with their owners and a link to each', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(BotsPage({ params: Promise.resolve({ locale: 'en' }) })).rejects.toThrow('NOT_FOUND')

    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    mockPost.mockResolvedValue({
      data: { bots: [bot({ state: 'paused', pauseReason: 'user', owner: { id: OWNER, email: null } })], next: null },
      response: { status: 200 }
    })
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByRole('rowheader', { name: 'Energy news' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Bots' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Bot',
      'Owner',
      'State',
      'Made',
      'Actions'
    ])
    expect(screen.getByText('The owner has no email yet')).toBeInTheDocument()
    expect(screen.getByText(/Paused, paused by the user/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Energy news' })).toHaveAttribute('href', `/en/admin/bots/${BOT}`)
  })

  it('lists a bot of an owner with no email, and one paused by its user, with the reason', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    mockPost.mockResolvedValue({
      data: {
        bots: [
          bot({ state: 'paused', pauseReason: 'blocked' }),
          bot({ id: OWNER, name: 'Plain', owner: { id: OWNER, email: null } })
        ],
        next: null
      },
      response: { status: 200 }
    })
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByText(/paused by the block/)).toBeInTheDocument()
    expect(screen.getByText('The owner has no email yet')).toBeInTheDocument()
  })

  it('searches, and shows the next page of the search that was made when asked', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    const cursor = { createdAt: at, id: BOT }
    const answers = [
      { bots: [bot()], next: cursor },
      { bots: [bot({ id: OWNER, name: 'Second bot' })], next: null },
      { bots: [], next: null }
    ]
    const asked = stubApi({ 'POST /api/admin/bots/search': () => json(answers.shift()) })
    mockPost.mockResolvedValue({ data: { bots: [], next: null }, response: { status: 200 } })
    renderIn('en', await BotsPage({ params: Promise.resolve({ locale: 'en' }) }))
    expect(screen.getByText('No bot matches the search.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Bot name, owner's email or id"), { target: { value: 'ann' } })
    press('Search')
    await screen.findByRole('rowheader', { name: 'Energy news' })
    expect(asked[0]).toMatchObject({ method: 'POST', body: { search: 'ann' } })

    fireEvent.change(screen.getByLabelText("Bot name, owner's email or id"), { target: { value: 'other' } })
    press('Show more')
    await screen.findByRole('rowheader', { name: 'Second bot' })
    expect(asked[1]).toMatchObject({ body: { search: 'ann', after: cursor } })
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()

    press('Search')
    await screen.findByText('No bot matches the search.')
  })
})

describe("a bot's page", () => {
  it('is not found for a bot that is not there, or for an admin without bots.view', async () => {
    mockGet.mockResolvedValue({ response: { status: 404 } })
    await expect(BotPage({ params: params() })).rejects.toThrow('NOT_FOUND')
    mockAccess.mockResolvedValue(access([PERMISSION.RunsView]))
    await expect(BotPage({ params: params() })).rejects.toThrow('NOT_FOUND')
  })

  it('says that the settings of a bot cannot be read, with the way back, and asks for nothing else of the API (I-179)', async () => {
    mockGet.mockResolvedValue({ response: { status: 409 }, error: { code: 'bot_unreadable', message: 'x' } })

    renderIn('en', await BotPage({ params: params() }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bot settings cannot be read')
    expect(screen.getByRole('link', { name: 'All bots' })).toHaveAttribute('href', '/en/admin/bots')
    expect(mockGet).toHaveBeenCalledTimes(1)
  })

  it('shows the owner, the settings and the runs, with the control of who may manage', async () => {
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.getByRole('link', { name: 'ann@example.com' })).toHaveAttribute('href', `/en/admin/users/${OWNER}`)
    expect(screen.getByText('Topics: Energy')).toBeInTheDocument()
    expect(screen.getByText('Tags in the bots library: news, sport')).toBeInTheDocument()
    expect(screen.getByText('Channels: @energy_channel')).toBeInTheDocument()
    expect(screen.getByText(/09:00, 18:00/)).toBeInTheDocument()
    expect(screen.getByText('Fixed items: 0')).toBeInTheDocument()
    expect(screen.getByText('Items in a post: at most 30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'What are fixed items?' })).toBeInTheDocument()
    expect(screen.getByText('Failed · Run now')).toBeInTheDocument()
    // 10:00 UTC, in Kyiv
    expect(screen.getAllByRole('link', { name: 'Dec 17, 2026, 12:00 PM GMT+2' })).not.toHaveLength(0)
    expect(
      screen.getAllByRole('link').some((link) => link.getAttribute('href') === `/en/admin/bots/${BOT}/runs/${RUN}`)
    ).toBe(true)
  })

  it('names the topics that have a limit of items of their own, and no others (I-189)', async () => {
    const topics = [
      { id: 'energy', name: 'Energy', parts: [], fixedItems: [], itemLimit: 4 },
      { id: 'economy', name: 'Economy', parts: [], fixedItems: [] },
      { id: 'local', name: 'Local', parts: [], fixedItems: [], itemLimit: 2 }
    ]
    mockGet.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/runs')
          ? { data: { runs: [] }, response: { status: 200 } }
          : { data: detail({}, { topics }), response: { status: 200 } }
      )
    )

    renderIn('en', await BotPage({ params: params() }))

    expect(screen.getByText('Items in a post: at most 30; of a topic: Energy: 4, Local: 2')).toBeInTheDocument()
  })

  it('says what a bot does with a post that waits for review: off, the rules of a wait that ends, and a wait with no end (task 24.4)', async () => {
    const rules = { waitHours: 6, noExpiry: false, atEnd: 'drop', freeItems: false }
    const shown = async (settings: object): Promise<void> => {
      mockGet.mockImplementation((path: string) =>
        Promise.resolve(
          path.endsWith('/runs')
            ? { data: { runs: [] }, response: { status: 200 } }
            : { data: detail({}, settings), response: { status: 200 } }
        )
      )
      renderIn('en', await BotPage({ params: params() }))
    }

    await shown({ reviewBeforePublishing: false })
    expect(screen.getByText('Review before publishing: off')).toBeInTheDocument()
    cleanup()
    await shown({ reviewBeforePublishing: true, reviewRules: { ...rules, freeItems: true } })
    expect(screen.getByText('Review before publishing: waits 6 h, then dropped, its items freed')).toBeInTheDocument()
    cleanup()
    await shown({ reviewBeforePublishing: true, reviewRules: { ...rules, atEnd: 'publish' } })
    expect(screen.getByText('Review before publishing: waits 6 h, then published by itself')).toBeInTheDocument()
    cleanup()
    await shown({ reviewBeforePublishing: true, reviewRules: { ...rules, noExpiry: true } })
    expect(screen.getByText('Review before publishing: no expiry, a reminder after 6 h')).toBeInTheDocument()
  })

  it('has no control and no runs for a viewer of bots alone, and tells a bot that has not run', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.queryByRole('button', { name: 'Pause the bot' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Runs' })).not.toBeInTheDocument()
  })

  it('shows a dash for a bot that has no tags', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path.endsWith('/runs') ? { runs: [] } : detail({}, { tags: [] }),
        response: { status: 200 }
      })
    )

    renderIn('en', await BotPage({ params: params() }))

    expect(screen.getByText('Tags in the bots library: —')).toBeInTheDocument()
  })

  it('shows an owner with no email by their id, and the reason of a pause', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path.endsWith('/runs')
          ? { runs: [] }
          : detail({ state: 'paused', pauseReason: 'blocked', owner: { id: OWNER, email: null } }),
        response: { status: 200 }
      })
    )
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.getByRole('link', { name: OWNER })).toBeInTheDocument()
    expect(screen.getByText(/paused by the block/)).toBeInTheDocument()
  })

  it("shows the sources of the bot's search, with the switch for one who manages the library only", async () => {
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.getByText('Web search (Tavily): On')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Switch/ })).not.toBeInTheDocument()
    cleanup()

    mockAccess.mockResolvedValue(access([...ALL, PERMISSION.LibraryManage]))
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.getByRole('button', { name: 'Switch off Web search (Tavily)' })).toBeInTheDocument()
  })

  it('tells a bot that has not run yet', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({ data: path.endsWith('/runs') ? { runs: [] } : detail(), response: { status: 200 } })
    )
    renderIn('en', await BotPage({ params: params() }))
    expect(screen.getByText('The bot has not run yet.')).toBeInTheDocument()
  })

  it('pauses, resumes and runs, reads the page again after each, and tells what was refused', async () => {
    const asked = stubApi({
      [`PUT /api/admin/bots/${BOT}/pause`]: () => json(bot({ state: 'paused', pauseReason: 'user' })),
      [`PUT /api/admin/bots/${BOT}/resume`]: () => json(bot()),
      [`POST /api/admin/bots/${BOT}/runs`]: () => refusal('run_in_progress', 409)
    })
    renderIn('en', await BotPage({ params: params() }))

    press('Pause the bot')
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1)
    })
    press('Run now')
    expect(await screen.findByRole('alert')).toHaveTextContent('running already')
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PUT /api/admin/bots/${BOT}/pause`,
      `POST /api/admin/bots/${BOT}/runs`
    ])
  })

  it('offers the resume of a paused bot', async () => {
    mockGet.mockImplementation((path: string) =>
      Promise.resolve({
        data: path.endsWith('/runs') ? { runs: [] } : detail({ state: 'paused', pauseReason: 'failures' }),
        response: { status: 200 }
      })
    )
    const asked = stubApi({ [`PUT /api/admin/bots/${BOT}/resume`]: () => json(bot()) })
    renderIn('en', await BotPage({ params: params() }))
    press('Resume the bot')
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })
})

describe("a run's page", () => {
  it('is not found without runs.view or for a run that is not there', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    await expect(AdminRunPage({ params: runParams() })).rejects.toThrow('NOT_FOUND')
    mockAccess.mockResolvedValue(access(ALL))
    mockGet.mockResolvedValue({ response: { status: 404 } })
    await expect(AdminRunPage({ params: runParams() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows the run with its post and no clearing for who may not manage runs, and the progress of one that works', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView, PERMISSION.RunsView]))
    const timeWindow = { from: '2026-12-16T22:30:00.000Z', to: at }
    mockGet.mockResolvedValue({ data: report({ timeWindow }), response: { status: 200 } })
    renderIn('en', await AdminRunPage({ params: runParams() }))
    expect(screen.getByText('@energy_channel')).toBeInTheDocument()
    expect(screen.getByText('Messages that reached the channel: 1 of 2.')).toBeInTheDocument()
    expect(screen.getByText('the post could not be cleared: refused')).toBeInTheDocument()
    expect(screen.getByText(/Dec 17, 2026, 12:30 AM GMT\+2.*Dec 17, 2026, 12:00 PM GMT\+2/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show what it takes' })).not.toBeInTheDocument()
  })

  it('shows an unfinished run as in progress, and a run with no post', async () => {
    mockGet.mockResolvedValue({ data: { ...report({ state: 'searching' }), posts: [] }, response: { status: 200 } })
    renderIn('en', await AdminRunPage({ params: runParams() }))
    expect(screen.getByRole('status')).toHaveTextContent('in progress')
    expect(screen.getByText('This run wrote no post.')).toBeInTheDocument()
  })

  it('clears: shows what goes, asks for the confirmation, and waits until the run is gone', async () => {
    const asked = stubApi({
      [`POST /api/admin/bots/${BOT}/runs/${RUN}/clear`]: (() => {
        const answers = [
          { outcome: 'shown', shown: toClear },
          { outcome: 'shown', shown: toClear },
          { outcome: 'shown', shown: { ...toClear, isNewest: false, outlets: { goes: [], stays: ['kept.example'] } } },
          { outcome: 'queued', runId: RUN }
        ]
        return () => json(answers.shift())
      })(),
      [`GET /api/admin/bots/${BOT}/runs/${RUN}`]: () => refusal('not_found', 404)
    })
    jest.useFakeTimers()
    try {
      renderIn('en', await AdminRunPage({ params: runParams() }))
      press('Show what it takes')
      await screen.findByText('gone.example')
      expect(screen.getByText(/It is the newest run of the bot/)).toBeInTheDocument()
      expect(screen.getByText(/^Dec 17, 2026, 12:00 PM GMT\+2, /)).toBeInTheDocument()
      press('Cancel')
      press('Show what it takes')
      await screen.findByText('gone.example')

      // The run changed since it was shown: it is shown again, and says so
      press('Clear the run now')
      await screen.findByText('kept.example')
      expect(screen.getByRole('alert')).toHaveTextContent('shown again')
      expect(screen.getByText(/A later run exists/)).toBeInTheDocument()

      press('Clear the run now')
      await screen.findByText(/Asked to clear it/)
      await act(async () => {
        await jest.advanceTimersByTimeAsync(2000)
      })
      await screen.findByText('The run is cleared.')
      press('Back to the bot')
      expect(mockPush).toHaveBeenCalledWith(`/en/admin/bots/${BOT}`)
      expect(asked.map(({ body }) => body)).toEqual([{}, {}, { confirm: true }, { confirm: true }, undefined])
    } finally {
      jest.useRealTimers()
    }
  })

  it('refreshes while the run is still there, then says it may not be deleted, and can be asked again', async () => {
    stubApi({
      [`POST /api/admin/bots/${BOT}/runs/${RUN}/clear`]: () => json({ outcome: 'queued', runId: RUN }),
      [`GET /api/admin/bots/${BOT}/runs/${RUN}`]: () => json(report())
    })
    jest.useFakeTimers()
    try {
      renderIn('en', await AdminRunPage({ params: runParams() }))
      fireEvent.click(screen.getByRole('button', { name: 'Show what it takes' }))
      await screen.findByText(/Asked to clear it/)
      for (let tick = 0; tick < 15; tick += 1) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(2000)
        })
      }
      await screen.findByText(/The run is still here/)
      expect(mockRefresh).toHaveBeenCalled()
      press('Ask again')
      expect(screen.getByRole('button', { name: 'Show what it takes' })).toBeInTheDocument()
    } finally {
      jest.useRealTimers()
    }
  })

  it('tells a refusal of the clearing: a run of the bot works', async () => {
    stubApi({ [`POST /api/admin/bots/${BOT}/runs/${RUN}/clear`]: () => refusal('run_in_progress', 409) })
    renderIn('en', await AdminRunPage({ params: runParams() }))
    press('Show what it takes')
    expect(await screen.findByRole('alert')).toHaveTextContent('running already')
  })
})
