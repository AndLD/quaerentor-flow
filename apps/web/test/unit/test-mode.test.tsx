import type { RunDetail, TestMode } from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import BotPage from '../../src/app/[locale]/app/bots/[botId]/page'
import RunPage from '../../src/app/[locale]/app/bots/[botId]/runs/[runId]/page'
import { RefusedTopic } from '../../src/components/bots/test/refused-topic'
import { TestCard } from '../../src/components/bots/test/test-card'
import { TestPostCard } from '../../src/components/bots/test/test-post-card'
import { nearestExample } from '../../src/lib/bots/nearest-example'
import { hasOwnGeminiKey, readIdeaAllowance, readTestMode, readTestPost } from '../../src/lib/bots/read-test'
import { json, refusal, stubApi } from './api-stub'
import { richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockBot = jest.fn()
const mockSetup = jest.fn()
const mockRun = jest.fn()
const mockRuns = jest.fn()
const mockServer = jest.fn()

jest.mock('../../src/lib/bots/read-standing', () => ({
  ...jest.requireActual<object>('../../src/lib/bots/read-standing'),
  readStanding: () => Promise.resolve({ access: 'owner', ownerName: 'Owner', guests: 0, lastSaved: null }),
  readSharing: () => Promise.resolve({ shared: [], guestCounts: {} }),
  readMyInvitations: () => Promise.resolve([])
}))
jest.mock('../../src/lib/guide/read-facts', () => ({
  readGuideFacts: () =>
    Promise.resolve({
      geminiKey: false,
      telegramBot: false,
      channel: false,
      digest: false,
      postSent: false,
      switchedOn: false
    })
}))
jest.mock('../../src/lib/session/read-session', () => ({
  readSession: () => Promise.resolve({ access: 'active', eraseAt: null, timeZone: 'UTC' })
}))
jest.mock('../../src/lib/bots/read-bots', () => ({
  readBot: () => mockBot() as unknown,
  readBotOrUnreadable: () => mockBot() as unknown,
  readBotSetup: () => mockSetup() as unknown,
  hasKeyOf: () => Promise.resolve(false)
}))
jest.mock('../../src/lib/bots/read-runs', () => ({
  readRun: () => mockRun() as unknown,
  readRuns: () => mockRuns() as unknown
}))
jest.mock('../../src/lib/limits/read-limits', () => ({
  readLimits: () => Promise.resolve({ limits: { bots: 1 }, botsUsed: 1, plan: 'free', runsUsed: 0, runsLeft: 1 })
}))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockServer(path) as unknown })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'Runs' }))
  }
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => mockRouter,
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const RUN_ID = '00000000-0000-4000-8000-0000000000c1'
const AT = '2026-12-12T09:00:00.000Z'
const START = `POST /api/bots/${BOT_ID}/runs/test`
const ANSWER = 'PUT /api/test-mode/residence'
const CHAT = 'GET /api/account/telegram'
const SEND = `POST /api/bots/${BOT_ID}/runs/${RUN_ID}/test-post`

const mode: TestMode = {
  residence: 'outside',
  regionRefused: false,
  wider: false,
  ready: true,
  left: 4,
  leftToday: 2,
  waiting: false,
  closed: false,
  serviceKeys: false
}

const card = (over: Partial<TestMode> = {}, lastRunId: string | null = null): ReturnType<typeof renderIn> =>
  renderIn(
    'en',
    <TestCard botId={BOT_ID} mode={{ ...mode, ...over }} example="space" lastRunId={lastRunId} timeZone="UTC" />
  )

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

afterEach(() => {
  jest.useRealTimers()
  jest.clearAllMocks()
})

describe('the test mode on a bot’s page', () => {
  it('asks where the user lives before the first run, and keeps the answer', async () => {
    const asked = stubApi({ [ANSWER]: () => json(mode) })
    card({ residence: 'unanswered' })

    expect(screen.queryByRole('button', { name: 'Run a free test' })).not.toBeInTheDocument()
    await act(async () => {
      press('No, I live elsewhere')
      await Promise.resolve()
    })

    expect(asked[0]).toMatchObject({ body: { outside: true } })
    expect(mockRouter.refresh).toHaveBeenCalled()
  })

  it('takes the answer that the user lives in a refused country', async () => {
    const asked = stubApi({ [ANSWER]: () => json(mode) })
    card({ residence: 'unanswered' })

    await act(async () => {
      press('Yes, I live there')
      await Promise.resolve()
    })

    expect(asked[0]).toMatchObject({ body: { outside: false } })
  })

  it('runs a test with the browser’s time zone and leads to its run', async () => {
    const asked = stubApi({ [START]: () => json({ id: RUN_ID }) })
    card({}, 'older')

    expect(screen.getByText('Free tests left: 4, of them today: 2.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See your last test post' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/older`
    )
    await act(async () => {
      press('Run a free test')
      await Promise.resolve()
    })

    expect(asked[0]?.body).toEqual({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
  })

  it('shows why the run did not start', async () => {
    stubApi({ [START]: () => refusal('test_busy', 503) })
    card()

    press('Run a free test')

    expect(await screen.findByRole('alert')).toHaveTextContent('The free tests are used up for now.')
  })

  it.each([
    [{ residence: 'inside' as const }, /No free test is made/, false],
    [{ regionRefused: true }, /No free test is made/, false],
    [{ closed: true }, /free test is closed for your account/, false],
    [{ left: 0, leftToday: 0 }, /Your free tests are used up/, false],
    [{ leftToday: 0, opensAt: AT }, /The next one opens Dec 12, 2026/, true],
    [{ leftToday: 0 }, /Today’s free tests are used up\./, true],
    [{ ready: false }, /free tests of the service are used up/, true],
    [{ serviceOpensAt: AT }, /free tests of the service are used up/, true]
  ])('says why none can run and shows a sample post: %o', (over, why, asks) => {
    card(over)

    expect(screen.getByText(why)).toBeInTheDocument()
    expect(screen.getByText(/An example, not real news/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Run a free test' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add your own Gemini key to go on' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tell me by email/ }) !== null).toBe(asks)
  })

  it('asks a user whose bots are on the service’s keys for no key of their own when no test can run (13.21)', () => {
    card({ left: 0, leftToday: 0, serviceKeys: true })

    expect(screen.getByText(/Your free tests are used up/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add your own Gemini key to go on' })).not.toBeInTheDocument()
  })

  it('asks to be told by email, once', async () => {
    const asked = stubApi({ 'POST /api/test-mode/wait': () => json(mode) })
    card({ ready: false })

    press('Tell me by email when a test is possible')

    expect(await screen.findByRole('status')).toHaveTextContent('We will email you')
    expect(asked).toHaveLength(1)
    card({ ready: false, waiting: true })
    expect(screen.getAllByRole('status')).toHaveLength(2)
  })
})

describe('a topic the test mode does not serve', () => {
  const refusal_ = { kind: 'sales' as const, topic: 'Buying weapons', reported: false }
  const REPORT = `POST /api/bots/${BOT_ID}/test-refusal/report`

  it('says which and why in place of the run, leads to the topics, and takes the report of a wrong refusal', async () => {
    const asked = stubApi({ [REPORT]: () => json({ refusal: { ...refusal_, reported: true } }) })
    renderIn(
      'en',
      <TestCard botId={BOT_ID} mode={mode} example="space" lastRunId={null} timeZone="UTC" refusal={refusal_} />
    )

    expect(screen.getByText('Topic: “Buying weapons”')).toBeInTheDocument()
    expect(screen.getByText('The sale of drugs or weapons is not served.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Run a free test' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change your topics' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/search`
    )
    await act(async () => {
      press('This is a mistake: report it')
      await Promise.resolve()
    })

    expect(asked).toHaveLength(1)
    expect(await screen.findByRole('status')).toHaveTextContent('You reported this refusal.')
  })

  it('names no topic where the provider refused, and shows a report already made', () => {
    renderIn('en', <RefusedTopic botId={BOT_ID} refusal={{ kind: 'provider', topic: '', reported: true }} />)

    expect(screen.queryByText(/^Topic:/)).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('You reported this refusal.')
  })

  it('reads the page again when the start is refused for a topic', async () => {
    stubApi({ [START]: () => refusal('test_topic_refused', 422) })
    card()

    await act(async () => {
      press('Run a free test')
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the post of a test run in Telegram', () => {
  const chat = (status: Parameters<typeof TestPostCard>[0]['status']): void => {
    renderIn('en', <TestPostCard botId={BOT_ID} runId={RUN_ID} status={status} />)
  }

  it('joins the private chat by one press and sends the post there as soon as it is joined', async () => {
    jest.useFakeTimers()
    let joined = false
    const link = { state: 'waiting' }
    const asked = stubApi({
      [CHAT]: () => json({ available: true, ...(joined ? { chat: { name: 'Ann', joinedAt: AT } } : { link }) }),
      [`POST /api/account/telegram/link`]: () => json({ url: 'https://t.me/bot?start=1', expiresAt: AT }),
      [SEND]: () => json({ queued: true })
    })
    chat({ chatJoined: false })

    await act(async () => {
      press('Send it to my Telegram')
      await Promise.resolve()
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000)
    })
    expect(screen.getByRole('link', { name: 'Open Telegram' })).toHaveAttribute('href', 'https://t.me/bot?start=1')
    expect(asked.filter(({ path }) => path.endsWith('/test-post'))).toHaveLength(0)

    joined = true
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000)
    })

    expect(asked.filter(({ path }) => path.endsWith('/test-post'))).toHaveLength(1)
    jest.useRealTimers()
  })

  it('says why joining did not work: a link that ended, a chat of another account, or a failure', async () => {
    jest.useFakeTimers()
    let answer: Response = json({ available: true, link: { state: 'waiting' } })
    let linked: Response = json({ url: 'https://t.me/bot?start=1', expiresAt: AT })
    stubApi({
      [CHAT]: () => answer.clone(),
      [`POST /api/account/telegram/link`]: () => linked.clone()
    })
    chat({ chatJoined: false })
    await act(async () => {
      press('Send it to my Telegram')
      await Promise.resolve()
    })
    answer = json({ available: true, link: { state: 'taken' } })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('joined to another account')

    answer = json({ available: true })
    linked = json({ code: 'validation_failed', message: 'no' }, 400)
    await act(async () => {
      press('Send it to my Telegram')
      await Promise.resolve()
    })
    expect(screen.getAllByRole('alert').map(({ textContent }) => textContent)).toContain(
      'That did not work. Try again.'
    )
    linked = json({ url: 'https://t.me/bot?start=2', expiresAt: AT })
    await act(async () => {
      press('Send it to my Telegram')
      await Promise.resolve()
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000)
    })
    expect(screen.getByRole('status')).toHaveTextContent('before Start was pressed')
    jest.useRealTimers()
  })

  it('sends the post that is ready and asks again until it is sent', async () => {
    jest.useFakeTimers()
    const asked = stubApi({ [SEND]: () => json({ queued: true }) })
    chat({ chatJoined: true })

    await act(async () => {
      press('Send it to my Telegram')
      await Promise.resolve()
    })

    expect(asked).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Sending…')
    mockRouter.refresh.mockClear()
    act(() => {
      jest.advanceTimersByTime(60_000)
    })
    expect(mockRouter.refresh.mock.calls.length).toBeGreaterThan(5)
  })

  it('waits for the sending of a run that just ended, and gives the button back when nothing arrives', () => {
    jest.useFakeTimers()
    renderIn('en', <TestPostCard botId={BOT_ID} runId={RUN_ID} status={{ chatJoined: true }} fresh />)

    expect(screen.getByRole('status')).toHaveTextContent('Sending…')
    act(() => {
      jest.advanceTimersByTime(60_000)
    })
    expect(screen.getByRole('button', { name: 'Send it to my Telegram' })).toBeInTheDocument()
  })

  it('says it was sent, or that it did not arrive', () => {
    chat({ chatJoined: true, sent: { state: 'sent', at: AT } })
    expect(screen.getByRole('status')).toHaveTextContent('Sent to your Telegram.')

    chat({ chatJoined: true, sent: { state: 'failed', at: AT } })
    expect(screen.getByText('The post did not reach your chat. You can try again.')).toBeInTheDocument()

    chat({ chatJoined: true, sent: { state: 'sending', at: AT } })
    expect(screen.getAllByRole('status')[1]).toHaveTextContent('Sending…')
  })
})

describe('the example nearest to a bot', () => {
  it('is chosen by the words of its topics, in both languages, and the first where none match', () => {
    const of = (name: string): string =>
      nearestExample({ topics: [{ name }], include: [] } as unknown as Parameters<typeof nearestExample>[0])

    expect(of('Space exploration')).toBe('space')
    expect(of('Сонячна енергетика')).toBe('energy')
    expect(of('Електромобілі та авто')).toBe('cars')
    expect(of('Cooking')).toBe('technology')
  })
})

describe('the reading of the test mode', () => {
  const answer = (status: number, data: unknown): void => {
    mockServer.mockResolvedValue({ data, response: new Response(null, { status }) })
  }

  it('reads the mode, the sending and whether the user has a key of Gemini', async () => {
    answer(200, mode)
    expect(await readTestMode()).toEqual(mode)
    answer(200, { chatJoined: true })
    expect(await readTestPost(BOT_ID, RUN_ID)).toEqual({ chatJoined: true })
    answer(404, undefined)
    expect(await readTestPost(BOT_ID, RUN_ID)).toBeNull()
    answer(200, { keys: [{ provider: 'gemini' }] })
    expect(await hasOwnGeminiKey()).toBe(true)
    answer(200, { keys: [{ provider: 'tavily' }] })
    expect(await hasOwnGeminiKey()).toBe(false)
    const allowance = { most: 10, left: 4, resetsAt: null, serviceUsedUp: false, readAt: '2026-12-29T10:00:00.000Z' }
    answer(200, allowance)
    expect(await readIdeaAllowance()).toEqual(allowance)
  })
})

const stage = { state: 'done', attempts: 1 } as const

function testRun(state: RunDetail['run']['state'], attempts = 1): RunDetail {
  return {
    run: {
      id: RUN_ID,
      botId: BOT_ID,
      trigger: 'test',
      state,
      botVersion: 1,
      timeWindow: { from: AT, to: AT },
      stages: { search: stage, writing: { state: 'running', attempts }, publishing: stage },
      createdAt: AT,
      updatedAt: AT
    },
    posts:
      state === 'previewed'
        ? [
            {
              destinationId: 'test-post',
              channel: 'test-post',
              state: 'pending',
              messages: [{ kind: 'text', body: 'A headline', sent: false, unknown: false }]
            }
          ]
        : [],
    problems: { failedSources: [], searchesLeftOut: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] },
    topics: [],
    kept: []
  }
}

describe("a test run's page", () => {
  const open = async (): Promise<void> => {
    renderIn('en', await RunPage({ params: Promise.resolve({ locale: 'en', botId: BOT_ID, runId: RUN_ID }) }))
  }
  const answers = (bodies: Record<string, unknown>): void => {
    mockServer.mockImplementation((path: string) =>
      Promise.resolve({ data: bodies[path], response: new Response(null, { status: 200 }) })
    )
  }

  beforeEach(() => {
    mockSetup.mockResolvedValue({ configuration: richBot.configuration })
    mockBot.mockResolvedValue({ bot: richBot, lastRun: null, runs: [] })
  })

  it('shows the post under the name of a test post, and offers it in Telegram', async () => {
    mockRun.mockResolvedValue(testRun('previewed'))
    answers({ '/bots/{botId}/runs/{runId}/test-post': { chatJoined: true }, '/test-mode': { ...mode, wider: true } })

    await open()

    // A post from the bot's own sources offers the wider search
    expect(screen.getByRole('button', { name: 'Run a wider test' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Test post' })).toHaveTextContent('Not sent to any channel: a test run')
    expect(screen.getByRole('button', { name: 'Send it to my Telegram' })).toBeInTheDocument()
  })

  it('says the model is busy while the run tries again', async () => {
    mockRun.mockResolvedValue(testRun('writing', 2))

    await open()

    expect(screen.getByText(/The model is busy/)).toBeInTheDocument()
  })

  it('shows a sample and offers an email for a run that failed on the service’s side', async () => {
    mockRun.mockResolvedValue(testRun('failed'))
    answers({ '/test-mode': mode })

    await open()

    expect(screen.getByText(/it does not count/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tell me by email when a test is possible' })).toBeInTheDocument()
  })
})

describe("a bot's page in the test mode", () => {
  it('offers a test run to a bot with no channel, and leads to its last one', async () => {
    mockBot.mockResolvedValue({
      bot: {
        ...richBot,
        configuration: { ...richBot.configuration, destinations: [] },
        nextRunAt: null
      },
      lastRun: null,
      runs: []
    })
    mockRuns.mockResolvedValue([
      { id: 'x', trigger: 'manual' },
      { id: RUN_ID, trigger: 'test' }
    ])
    mockServer.mockResolvedValue({ data: mode, response: new Response(null, { status: 200 }) })

    renderIn('en', await BotPage({ params: Promise.resolve({ locale: 'en', botId: BOT_ID }) }))

    expect(screen.getByRole('button', { name: 'Run a free test' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See your last test post' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/${RUN_ID}`
    )
  })

  it('offers it to a bot with a channel whose user has no key, and none for a bot with a channel and a key', async () => {
    mockBot.mockResolvedValue({ bot: { ...richBot, nextRunAt: null }, lastRun: null, runs: [] })
    mockRuns.mockResolvedValue(null)
    const answers = (provider: string): void => {
      mockServer.mockImplementation((path: string) =>
        Promise.resolve({
          data: path === '/test-mode' ? mode : { keys: [{ provider }] },
          response: new Response(null, { status: 200 })
        })
      )
    }

    answers('tavily')
    const offered = renderIn('en', await BotPage({ params: Promise.resolve({ locale: 'en', botId: BOT_ID }) }))
    expect(screen.getByRole('button', { name: 'Run a free test' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See your last test post' })).not.toBeInTheDocument()
    offered.unmount()

    answers('gemini')
    renderIn('en', await BotPage({ params: Promise.resolve({ locale: 'en', botId: BOT_ID }) }))
    expect(screen.queryByRole('button', { name: 'Run a free test' })).not.toBeInTheDocument()
  })
})
