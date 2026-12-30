import type { RunDetail } from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import RunPage from '../../src/app/[locale]/app/bots/[botId]/runs/[runId]/page'
import RunsPage from '../../src/app/[locale]/app/bots/[botId]/runs/page'
import { RunPosts } from '../../src/components/bots/runs/run-posts'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockRuns = jest.fn()
const mockRun = jest.fn()
const mockSetup = jest.fn()
const mockStatistics = jest.fn()

jest.mock('../../src/lib/bots/read-standing', () => ({
  ...jest.requireActual<object>('../../src/lib/bots/read-standing'),
  readStanding: () => Promise.resolve({ access: 'owner', ownerName: 'Owner', guests: 0, lastSaved: null }),
  readSharing: () => Promise.resolve({ shared: [], guestCounts: {} }),
  readMyInvitations: () => Promise.resolve([])
}))
jest.mock('../../src/lib/session/read-session', () => ({
  readSession: () => Promise.resolve({ access: 'active', eraseAt: null, timeZone: 'UTC' })
}))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBotSetup: () => mockSetup() as unknown }))
jest.mock('../../src/lib/bots/read-runs', () => ({
  readRuns: () => mockRuns() as unknown,
  readRun: () => mockRun() as unknown
}))
jest.mock('../../src/lib/bots/read-statistics', () => ({ readBotStatistics: () => mockStatistics() as unknown }))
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
const stage = { state: 'done', attempts: 1 } as const

const run: RunDetail['run'] = {
  id: RUN_ID,
  botId: BOT_ID,
  trigger: 'manual',
  state: 'not_delivered',
  botVersion: 1,
  timeWindow: { from: AT, to: AT },
  stages: { search: stage, writing: stage, publishing: { state: 'failed', attempts: 3, error: 'no channel' } },
  createdAt: AT,
  updatedAt: AT
}
const post: RunDetail['posts'][number] = {
  destinationId: 'main',
  channel: '@news',
  state: 'partly',
  error: 'Telegram refused',
  messages: [
    { kind: 'text', body: '<b>Sent</b>', sent: true, unknown: false },
    { kind: 'text', body: 'Left', sent: false, unknown: false },
    { kind: 'photo', body: 'https://a.example/p.png', sent: false, unknown: true }
  ],
  deliveredAt: AT
}
const detail: RunDetail = {
  run,
  posts: [post],
  problems: { failedSources: [], searchesLeftOut: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] },
  topics: [
    {
      topicId: 'energy',
      name: 'Energy',
      found: 3,
      sameLinks: 0,
      outOfScope: 0,
      excluded: 2,
      unjudged: 0,
      kept: 1,
      sameEvents: 0,
      taken: 1,
      byGroup: [{ group: 'war', count: 1 }, { count: 1 }],
      bySource: [{ source: 'tavily', count: 3 }]
    }
  ],
  kept: [
    { title: 'Low', link: 'https://a.example/1', source: 'a.example', publishedAt: AT, fate: 'same_event' },
    {
      title: 'High',
      link: 'https://a.example/2',
      source: 'a.example',
      publishedAt: AT,
      fate: 'taken',
      topic: 'Energy',
      importance: 5
    },
    { title: 'Older', link: 'https://a.example/3', source: 'a.example', publishedAt: AT, fate: 'kept' }
  ]
}

const params = Promise.resolve({ locale: 'en', botId: BOT_ID, runId: RUN_ID })

beforeEach(() => {
  mockSetup.mockResolvedValue({ id: BOT_ID, name: 'News' })
  mockRuns.mockResolvedValue([run, { ...run, id: 'r2', state: 'skipped', skipReason: 'limit' }])
  mockRun.mockResolvedValue(detail)
  mockStatistics.mockResolvedValue({
    periods: {
      today: { found: 9, taken: 4, published: 2, rejected: 1, deleted: 1 },
      last7Days: { found: 19, taken: 14, published: 12, rejected: 1, deleted: 1 },
      last30Days: { found: 29, taken: 24, published: 22, rejected: 1, deleted: 1 }
    },
    channels: [
      {
        chat: '@news',
        today: { published: 2, deleted: 1 },
        last7Days: { published: 12, deleted: 1 },
        last30Days: { published: 22, deleted: 1 }
      }
    ]
  })
})

describe("a bot's runs", () => {
  it('are listed with how each ended and why one did not start', async () => {
    renderIn('en', await RunsPage({ params }))

    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('The post reached no channel')
    expect(items[0]).toHaveTextContent('The post reached no channel · Run now')
    expect(items[1]).toHaveTextContent('The runs of 24 hours were used up')
    expect(screen.getAllByRole('link', { name: /2026/ })[0]).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/${RUN_ID}`
    )
  })

  it('say what asked for each run, a skipped one too', async () => {
    const skipped = { ...run, state: 'skipped', skipReason: 'running' } as const
    mockRuns.mockResolvedValue([
      { ...skipped, id: 'r1', trigger: 'scheduled' },
      { ...skipped, id: 'r2', trigger: 'manual' },
      { ...skipped, id: 'r3', trigger: 'preview' },
      { ...skipped, id: 'r4', trigger: 'test' },
      { ...skipped, id: 'r5', trigger: 'manual', byAdmin: true }
    ])
    renderIn('en', await RunsPage({ params }))

    const items = screen.getAllByRole('listitem')
    for (const [index, asked] of ['Scheduled', 'Run now', 'Preview', 'Test run', 'An admin’s run'].entries()) {
      expect(items[index]).toHaveTextContent(`Skipped · ${asked}`)
      expect(items[index]).toHaveTextContent('Another run of the bot was not finished')
    }
  })

  it('say so while there is none', async () => {
    mockRuns.mockResolvedValue([])
    renderIn('en', await RunsPage({ params }))

    expect(screen.getByText('No runs yet')).toBeVisible()
  })

  it('come with the statistics of the bot, by period and by channel', async () => {
    renderIn('en', await RunsPage({ params }))

    const statistics = screen.getByRole('region', { name: 'Statistics' })
    const rows = within(within(statistics).getByRole('table', { name: 'By period' })).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('News found')
    expect(rows[1]).toHaveTextContent('9')
    expect(rows[3]).toHaveTextContent('Posts published')
    expect(rows[3]).toHaveTextContent('22')
    expect(
      within(within(statistics).getByRole('table', { name: 'By channel' })).getAllByRole('row')[1]
    ).toHaveTextContent('@news')
  })

  it('show no table of channels while no post has reached one', async () => {
    mockStatistics.mockResolvedValue({ ...((await mockStatistics()) as object), channels: [] })
    renderIn('en', await RunsPage({ params }))

    expect(screen.queryByRole('table', { name: 'By channel' })).not.toBeInTheDocument()
  })

  it('are not found for a bot of another user', async () => {
    mockSetup.mockResolvedValue(null)
    await expect(RunsPage({ params })).rejects.toThrow('NOT FOUND')
    mockSetup.mockResolvedValue({ id: BOT_ID, name: 'News' })
    mockStatistics.mockResolvedValue(null)
    await expect(RunsPage({ params })).rejects.toThrow('NOT FOUND')
    mockRun.mockResolvedValue(null)
    await expect(RunPage({ params })).rejects.toThrow('NOT FOUND')
  })
})

describe('the page of a run that waits for review', () => {
  it('shows its post for editing in place of the posts of a run, and no resend', async () => {
    const waiting = {
      ...detail,
      run: {
        ...run,
        state: 'awaiting_review',
        review: { state: 'waiting', expiresAt: '2026-12-13T09:00:00.000Z', edited: false }
      },
      posts: [{ ...post, state: 'pending', blocks: [{ kind: 'lines', lines: ['Hello'] }] }]
    } as RunDetail
    mockRun.mockResolvedValue(waiting)

    renderIn('en', await RunPage({ params }))

    expect(screen.getByRole('heading', { name: 'A post waits for your review' })).toBeVisible()
    expect(screen.getByLabelText('Part 1, line 1')).toHaveValue('Hello')
    expect(screen.getByRole('button', { name: 'Publish' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull()
  })
})

describe('the page of a run', () => {
  it('shows how it went, its breakdown with the total of the topics, and the news that passed, the most important first', async () => {
    mockRun.mockResolvedValue({
      ...detail,
      topics: [
        ...detail.topics,
        {
          topicId: 'energy',
          partId: 'nuclear',
          name: 'Energy, nuclear',
          found: 4,
          sameLinks: 1,
          outOfScope: 0,
          excluded: 1,
          unjudged: 0,
          kept: 2,
          sameEvents: 1,
          taken: 1,
          byGroup: [{ group: 'war', count: 1 }],
          bySource: [
            { source: 'tavily', count: 2 },
            { source: 'rss', count: 2 }
          ]
        }
      ]
    })
    renderIn('en', await RunPage({ params }))

    expect(screen.getByText('Publishing: no channel')).toBeVisible()
    // The total is always open: the sum of the rows, the groups and the sources added by name
    const total = screen.getByRole('region', { name: 'All topics' })
    expect(total).toBeVisible()
    expect(within(total).getByText('Found').nextSibling).toHaveTextContent('7')
    expect(within(total).getByText('Left out').nextSibling).toHaveTextContent('3')
    expect(total).toHaveTextContent('Left out by: war 2, shown by fixed items 1')
    expect(total).toHaveTextContent('Found by: tavily 5, rss 2')
    // The counts of each topic are behind a button
    expect(screen.queryByRole('region', { name: 'Energy' })).not.toBeInTheDocument()
    const show = screen.getByRole('button', { name: 'Show the counts of each topic (2)' })
    expect(show).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(show)
    const topic = screen.getByRole('region', { name: 'Energy' })
    expect(topic).toHaveTextContent('Left out by: war 1, shown by fixed items 1')
    expect(topic).toHaveTextContent('Found by: tavily 3')
    expect(screen.getByRole('region', { name: 'Energy, nuclear' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Hide the counts of each topic' }))
    expect(screen.queryByRole('region', { name: 'Energy' })).not.toBeInTheDocument()
  })

  it('folds the items that passed under a heading that counts them, and opens them by it', async () => {
    renderIn('en', await RunPage({ params }))

    const fold = screen.getByRole('button', { name: 'Items that passed · 3 items' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: /Items that passed/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'High' })).not.toBeInTheDocument()
    fireEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    const [first, second] = within(screen.getByRole('region', { name: /Items that passed/ })).getAllByRole('listitem')
    expect(first).toHaveTextContent('High')
    expect(first).toHaveTextContent('a.example · Energy · importance 5 · taken')
    expect(second).toHaveTextContent('a.example · same event')
    fireEvent.click(fold)
    expect(screen.queryByRole('link', { name: 'High' })).not.toBeInTheDocument()
  })

  it('names what the run went without, each with why (I-112)', async () => {
    mockRun.mockResolvedValue({
      ...detail,
      problems: {
        webLeftOut: true,
        leftOutOfRussia: 3,
        failedSources: [{ source: 'tavily', reason: 'Tavily answered 401' }],
        searchesLeftOut: [
          { source: 'google-news', count: 2, reason: 'Google News could not be read: news.google.com answered 429' }
        ],
        leftOutItems: [{ item: 'Rates: {USD}', reason: 'api.example answered 500' }],
        footerFallbacks: [{ channel: '@energy', reason: 'the text repeats an earlier one' }],
        channelsLeftOut: []
      }
    })
    renderIn('en', await RunPage({ params }))

    const problems = screen.getByRole('region', { name: 'What the run went without' })
    expect(problems).toHaveTextContent('This test run left out the web search (Tavily)')
    expect(problems).toHaveTextContent('3 links were left out because the media is from Russia')
    expect(problems).toHaveTextContent('The source “tavily” failed: Tavily answered 401')
    expect(problems).toHaveTextContent(
      'The source “google-news”: 2 searches were left out after all their tries, and the run went on with the rest. The last reason: Google News could not be read: news.google.com answered 429'
    )
    expect(problems).toHaveTextContent('The fixed item “Rates: {USD}” was left out: api.example answered 500')
    expect(problems).toHaveTextContent('The footer line for @energy shows its spare text: the text repeats')
  })

  it('names the channels the run went without because they were a test or off, the digest as the private chat (task 21.14)', async () => {
    mockRun.mockResolvedValue({
      ...detail,
      problems: {
        failedSources: [],
        searchesLeftOut: [],
        leftOutItems: [],
        footerFallbacks: [],
        channelsLeftOut: [
          { channel: '@energy_test', mode: 'test' },
          { channel: 'private-chat', mode: 'off' }
        ]
      }
    })
    renderIn('en', await RunPage({ params }))

    const problems = screen.getByRole('region', { name: 'What the run went without' })
    expect(problems).toHaveTextContent('@energy_test is a test channel and got no post of this run.')
    expect(problems).toHaveTextContent('Your private chat was off and got no post of this run.')
  })

  it('counts the readers that got the post, naming no one', async () => {
    mockRun.mockResolvedValue({
      ...detail,
      problems: {
        failedSources: [],
        searchesLeftOut: [],
        leftOutItems: [],
        footerFallbacks: [],
        channelsLeftOut: [],
        readers: { total: 3, reached: 2 }
      }
    })
    renderIn('en', await RunPage({ params }))
    expect(screen.getByRole('region', { name: 'What the run went without' })).toHaveTextContent(
      '2 of 3 readers got the post.'
    )
  })

  it('says why no reader got the post, with no count', async () => {
    mockRun.mockResolvedValue({
      ...detail,
      problems: {
        failedSources: [],
        searchesLeftOut: [],
        leftOutItems: [],
        footerFallbacks: [],
        channelsLeftOut: [],
        readers: { total: 0, reached: 0, held: 'no-permission' }
      }
    })
    renderIn('en', await RunPage({ params }))
    const held = screen.getByRole('region', { name: 'What the run went without' })
    expect(held).toHaveTextContent('the owner of this bot may not have readers now')
    expect(held).not.toHaveTextContent('readers got the post')
  })

  it('reads itself again while its run is not finished, and says so', async () => {
    mockRun.mockResolvedValue({ ...detail, run: { ...run, trigger: 'preview', state: 'writing' } })
    jest.useFakeTimers()
    const { unmount } = renderIn('en', await RunPage({ params }))

    expect(screen.getByRole('status')).toHaveTextContent('The run is still going. This page updates itself.')
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    expect(mockRouter.refresh).toHaveBeenCalled()
    unmount()
    jest.useRealTimers()
  })

  it('says so for a run with nothing recorded and no post', async () => {
    mockRun.mockResolvedValue({
      run: { ...run, state: 'skipped', skipReason: 'paused', timeWindow: undefined, stages: run.stages },
      topics: [],
      kept: [],
      posts: [],
      problems: { failedSources: [], searchesLeftOut: [], leftOutItems: [], footerFallbacks: [], channelsLeftOut: [] }
    })
    renderIn('en', await RunPage({ params }))

    expect(screen.getByText('Nothing was recorded for this run.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Items that passed · 0 items' }))
    expect(screen.getByText('No item passed the selection.')).toBeVisible()
    expect(screen.getByText('This run wrote no post.')).toBeVisible()
    expect(screen.getByText('The bot was paused')).toBeVisible()
  })
})

describe('the posts of a run', () => {
  const show = (state: RunDetail['run']['state'], posts = [post], preview = false): void => {
    renderIn(
      'en',
      <RunPosts botId={BOT_ID} runId={RUN_ID} state={state} preview={preview} posts={posts} timeZone="UTC" />
    )
  }
  const path = `/api/bots/${BOT_ID}/runs/${RUN_ID}`

  afterEach(() => {
    jest.useRealTimers()
  })

  it('tells that a preview is not sent, with nothing to send or take down', () => {
    show('previewed', [{ ...post, state: 'pending', error: undefined, messages: [] }], true)

    expect(screen.getByRole('region', { name: '@news' })).toHaveTextContent('Not sent: a preview')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('names the digest as the private chat, and says it can be taken down for 48 hours only', () => {
    show('published', [
      {
        ...post,
        channel: 'private-chat',
        state: 'delivered',
        error: undefined,
        deliveredAt: '2026-12-12T10:00:00.000Z'
      }
    ])

    const digest = screen.getByRole('region', { name: 'Your private chat' })
    expect(digest).toHaveTextContent('taken down for 48 hours')
    expect(screen.queryByText('private-chat')).not.toBeInTheDocument()
  })

  it('tells where each stands, with the messages that did not go out', () => {
    show('published')

    const channel = screen.getByRole('region', { name: '@news' })
    expect(channel).toHaveTextContent('Sent in part')
    expect(channel).toHaveTextContent('Telegram refused')
    expect(channel).toHaveTextContent('This message was not sent.')
    expect(channel).toHaveTextContent('this message may have gone out')
    expect(channel).toHaveTextContent('https://a.example/p.png')
    expect(channel).toHaveTextContent('Messages that reached the channel: 1 of 3.')
    expect(screen.queryByRole('button', { name: 'Send again' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send the rest' })).toBeEnabled()
  })

  it('tells that the rest comes by itself while the run is publishing, and offers no resend then', () => {
    show('publishing')

    expect(screen.getByRole('region', { name: '@news' })).toHaveTextContent('The service sends the rest by itself')
    expect(screen.queryByRole('button', { name: 'Send the rest' })).not.toBeInTheDocument()
  })

  it('sends the rest held back after a message with no answer, only when asked', async () => {
    const [sent, left, unanswered] = post.messages
    const asked = stubApi({ [`POST ${path}/resend`]: () => json({ queued: true }) })
    show('published', [{ ...post, messages: [sent, unanswered, left].flatMap((message) => message ?? []) }])

    expect(screen.getByRole('region', { name: '@news' })).toHaveTextContent('The service does not send the rest')
    fireEvent.click(screen.getByRole('button', { name: 'Send the rest' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Asked to send it again.')
    })
    expect(asked.map(({ method, path: to }) => `${method} ${to}`)).toEqual([`POST ${path}/resend`])
  })

  it('takes a post down once confirmed, and asks for the page again for a while', async () => {
    const asked = stubApi({ [`POST ${path}/take-down`]: () => json({ queued: true }) })
    show('published', [{ ...post, state: 'delivered' }])

    fireEvent.click(screen.getByRole('button', { name: 'Take the post down' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(asked).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Take the post down' }))
    jest.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, take it down' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Asked to take it down.')
    })
    act(() => {
      jest.advanceTimersByTime(60_000)
    })
    expect(mockRouter.refresh).toHaveBeenCalledTimes(10)
  })

  it('sends again a post that reached no channel, and tells a refusal', async () => {
    const asked = stubApi({ [`POST ${path}/resend`]: () => refusal('not_found', 404) })
    show('not_delivered', [{ ...post, state: 'failed', deliveredAt: undefined }])
    expect(screen.queryByRole('button', { name: 'Take the post down' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Send again' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeVisible()
    })
    expect(asked.map(({ method, path: to }) => `${method} ${to}`)).toEqual([`POST ${path}/resend`])
  })
})
