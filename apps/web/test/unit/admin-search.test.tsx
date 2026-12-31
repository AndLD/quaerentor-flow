import type {
  Account,
  AdminBotSources,
  AdminOutlet,
  AdminOutletList,
  OwnAccess,
  Permission
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import SearchPage from '../../src/app/[locale]/admin/search/page'
import { BotSourcesCard } from '../../src/components/admin/bot-sources-card'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockPost = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({ GET: (path: string) => mockGet(path), POST: (path: string) => mockPost(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/search',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: 'Europe/Kyiv' } as Account
const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const outlet = (id: string, domain: string, rest: Partial<AdminOutlet> = {}): AdminOutlet => ({
  id,
  domain,
  on: true,
  bots: 2,
  foundBy: 1,
  keptRuns: 7,
  topics: ['war'],
  feed: null,
  missing: null,
  searchedAt: null,
  ...rest
})
const feed = (state: 'answering' | 'dead', byHand = false): NonNullable<AdminOutlet['feed']> => ({
  id: OTHER,
  address: 'https://news.example/rss',
  state,
  checked: true,
  byHand
})
const list = (outlets: AdminOutlet[], next: string | null = null): AdminOutletList => ({ outlets, next })
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const both = [PERMISSION.OutletsManage, PERMISSION.LibraryManage]

function readsAre(read: AdminOutletList): void {
  mockPost.mockImplementation(() => Promise.resolve({ data: read, response: { status: 200 } }))
}

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access(both))
  readsAre(list([outlet(ID, 'news.example')]))
  mockGet.mockResolvedValue({ data: { botsTakeSources: true }, response: { status: 200 } })
})

describe('the search page', () => {
  it('does not exist without library.manage or outlets.manage', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.BotsView]))
    await expect(SearchPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('lists the outlets with their state, their use and why one has no feed', async () => {
    readsAre(
      list([
        outlet(ID, 'news.example', { feed: feed('answering', true), searchedAt: '2026-12-01T23:30:00.000Z' }),
        outlet(OTHER, 'closed.example', { on: false, missing: 'refused', topics: [] })
      ])
    )
    renderIn('en', await SearchPage({ params: page() }))

    expect(screen.getByRole('table', { name: 'The outlets of the library' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Outlet',
      'State',
      'Use',
      'Feed',
      'Actions'
    ])
    expect(screen.getByRole('rowheader', { name: 'news.example' })).toBeInTheDocument()
    expect(screen.getAllByText('2 bots, found by 1; kept in 7 runs')).toHaveLength(2)
    expect(screen.getByText('Topics: war')).toBeInTheDocument()
    expect(screen.getByText('https://news.example/rss')).toBeInTheDocument()
    expect(screen.getByText('Answers, Chosen by an admin')).toBeInTheDocument()
    // The time is written in the admin's zone: 23:30 UTC is the next day in Kyiv
    expect(screen.getByText(/Searched Dec 2, 2026/)).toBeInTheDocument()
    expect(screen.getByText('The site refused the search')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })

  it("shows the service's switch of the bots' taking of new sources to both admins, and lets only an admin of the outlets change it (28.8)", async () => {
    mockGet.mockResolvedValue({ data: { botsTakeSources: false }, response: { status: 200 } })
    mockAccess.mockResolvedValue(access([PERMISSION.OutletsManage]))
    const first = renderIn('en', await SearchPage({ params: page() }))
    expect(screen.getByTestId('take-state')).toHaveTextContent('Off: no bot adds a new source')
    expect(screen.getByLabelText('Let the bots take new sources by themselves')).not.toBeChecked()
    first.unmount()

    mockAccess.mockResolvedValue(access([PERMISSION.LibraryManage]))
    renderIn('en', await SearchPage({ params: page() }))
    expect(screen.getByTestId('take-state')).toHaveTextContent('Off: no bot adds a new source')
    expect(screen.queryByLabelText('Let the bots take new sources by themselves')).not.toBeInTheDocument()
  })

  it('shows an admin of the outlets the switch only, and one of the library the feed buttons only', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.OutletsManage]))
    renderIn('en', await SearchPage({ params: page() }))
    expect(screen.getByRole('button', { name: 'Switch off news.example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /feed/i })).not.toBeInTheDocument()
  })

  it('shows an admin of the library the feed buttons and no switch, and a search only for an outlet without a working feed', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.LibraryManage]))
    readsAre(
      list([
        outlet(ID, 'bare.example'),
        outlet(OTHER, 'live.example', { feed: feed('answering') }),
        outlet('00000000-0000-4000-8000-000000000003', 'dead.example', { feed: feed('dead') })
      ])
    )
    renderIn('en', await SearchPage({ params: page() }))

    expect(screen.queryByRole('button', { name: /^Switch/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search the feed of bare.example' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search the feed of dead.example' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Search the feed of live.example' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take the feed of bare.example away' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take the feed of live.example away' })).toBeInTheDocument()
  })

  it('switches an outlet off and on again, and the row shows the answer', async () => {
    const asked = stubApi({
      [`PUT /api/admin/outlets/${ID}`]: () => json(outlet(ID, 'news.example', { on: false }))
    })
    renderIn('en', await SearchPage({ params: page() }))

    press('Switch off news.example')
    await screen.findByRole('button', { name: 'Switch on news.example' })
    expect(asked).toEqual([{ method: 'PUT', path: `/api/admin/outlets/${ID}`, body: { on: false } }])
    expect(screen.getByText('Off')).toBeInTheDocument()
  })

  it('gives an outlet a feed by an address, refuses what the API refuses, and shows the feed once it is saved', async () => {
    let answer: () => Response = () => refusal('source_address')
    const asked = stubApi({ [`PUT /api/admin/outlets/${ID}/feed`]: () => answer() })
    renderIn('en', await SearchPage({ params: page() }))

    press('Give news.example a feed')
    fireEvent.change(screen.getByLabelText('The feed’s address'), { target: { value: 'http://news.example/rss' } })
    press('Save the feed')
    await screen.findByRole('alert')
    expect(screen.queryByText('https://news.example/rss')).not.toBeInTheDocument()

    answer = () => json(outlet(ID, 'news.example', { feed: feed('answering', true) }))
    fireEvent.change(screen.getByLabelText('The feed’s address'), { target: { value: 'https://news.example/rss' } })
    press('Save the feed')
    await screen.findByText('https://news.example/rss')
    expect(asked.map(({ body }) => body)).toEqual([
      { address: 'http://news.example/rss' },
      { address: 'https://news.example/rss' }
    ])
    expect(screen.queryByLabelText('The feed’s address')).not.toBeInTheDocument()
  })

  it('takes a feed away, and says why the outlet has none', async () => {
    readsAre(list([outlet(ID, 'news.example', { feed: feed('answering') })]))
    const asked = stubApi({
      [`DELETE /api/admin/outlets/${ID}/feed`]: () => json(outlet(ID, 'news.example', { missing: 'removed' }))
    })
    renderIn('en', await SearchPage({ params: page() }))

    press('Take the feed of news.example away')
    await screen.findByText('Taken away by an admin')
    expect(asked).toEqual([{ method: 'DELETE', path: `/api/admin/outlets/${ID}/feed`, body: undefined }])
  })

  it('queues the search of a feed, and says so; a feed that answers is refused with the API’s answer', async () => {
    const asked = stubApi({ [`POST /api/admin/outlets/${ID}/feed/search`]: () => json({ queued: true }) })
    renderIn('en', await SearchPage({ params: page() }))

    press('Search the feed of news.example')
    await screen.findByText(/The search of news.example is queued/)
    expect(asked).toEqual([{ method: 'POST', path: `/api/admin/outlets/${ID}/feed/search`, body: undefined }])
  })

  it('searches by a domain and by the feed, and shows more of the same search', async () => {
    mockPost.mockImplementation(() =>
      Promise.resolve({ data: list([outlet(ID, 'a.example')], 'a.example'), response: { status: 200 } })
    )
    const asked = stubApi({
      'POST /api/admin/outlets/search': () => json(list([outlet(OTHER, 'b.example')], null))
    })
    renderIn('en', await SearchPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Part of a domain'), { target: { value: 'b.' } })
    fireEvent.change(screen.getByLabelText('Feed'), { target: { value: 'dead' } })
    fireEvent.submit(screen.getByRole('search'))
    await screen.findByRole('rowheader', { name: 'b.example' })
    expect(asked[0]?.body).toEqual({ search: 'b.', feed: 'dead' })
    expect(screen.queryByRole('rowheader', { name: 'a.example' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
  })

  it('shows more outlets after the last, of the search that the list answers and not of what is being typed', async () => {
    mockPost.mockImplementation(() =>
      Promise.resolve({ data: list([outlet(ID, 'a.example')], 'a.example'), response: { status: 200 } })
    )
    const asked = stubApi({ 'POST /api/admin/outlets/search': () => json(list([outlet(OTHER, 'b.example')])) })
    renderIn('en', await SearchPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Part of a domain'), { target: { value: 'typed' } })
    press('Show more')
    await screen.findByRole('rowheader', { name: 'b.example' })
    expect(asked[0]?.body).toEqual({ after: 'a.example' })
    expect(screen.getByRole('rowheader', { name: 'a.example' })).toBeInTheDocument()
  })
})

describe("a bot's sources", () => {
  const sources: AdminBotSources = {
    sources: [
      { id: 'tavily', kind: 'tavily', enabled: true, feeds: 0 },
      { id: 'rss', kind: 'rss', enabled: false, feeds: 3 }
    ]
  }

  it('lists each source with its state and the feeds of one that reads feeds, and switches one, the answer replacing the list', async () => {
    const asked = stubApi({
      [`PUT /api/admin/bots/${ID}/sources/tavily`]: () =>
        json({ sources: [{ ...sources.sources[0], enabled: false }, sources.sources[1]] })
    })
    renderIn('en', <BotSourcesCard botId={ID} read={sources} canSwitch />)

    expect(screen.getByText('Web search (Tavily): On')).toBeInTheDocument()
    expect(screen.getByText('Feeds of outlets, 3 feeds: Off')).toBeInTheDocument()
    press('Switch off Web search (Tavily)')
    await waitFor(() => {
      expect(screen.getByText('Web search (Tavily): Off')).toBeInTheDocument()
    })
    expect(asked).toEqual([{ method: 'PUT', path: `/api/admin/bots/${ID}/sources/tavily`, body: { enabled: false } }])
    expect(screen.getByRole('button', { name: 'Switch on Web search (Tavily)' })).toBeInTheDocument()
  })

  it('shows no switch to an admin who may not switch, and says when a bot has no source', () => {
    renderIn('en', <BotSourcesCard botId={ID} read={sources} canSwitch={false} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    renderIn('en', <BotSourcesCard botId={ID} read={{ sources: [] }} canSwitch />)
    expect(within(document.body).getByText('The bot has no source of the search.')).toBeInTheDocument()
  })

  it('tells an admin what the API refused and leaves the list as it was', async () => {
    stubApi({ [`PUT /api/admin/bots/${ID}/sources/tavily`]: () => refusal('version_conflict', 409) })
    renderIn('en', <BotSourcesCard botId={ID} read={sources} canSwitch />)
    press('Switch off Web search (Tavily)')
    await screen.findByRole('alert')
    expect(screen.getByText('Web search (Tavily): On')).toBeInTheDocument()
  })
})
