import {
  type Account,
  NO_COUNTS_SHOWN,
  type OutsideSource,
  type OutsideSources,
  type OwnAccess,
  PERMISSION,
  type Permission
} from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import OutsideSourcesPage from '../../src/app/[locale]/admin/outside-sources/page'
import { ADMIN_PAGES, adminPageAt, isOpenTo } from '../../src/lib/admin/pages'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/outside-sources',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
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
  roles: [{ id: ROLE, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})

const NO_REQUESTS = { requests: 0, refused: 0, failed: 0 }
const NOTHING = { pause: null, perMinute: null, perHour: null, atOnce: null }
const google: OutsideSource = {
  id: 'google-news',
  named: true,
  limit: { ...NOTHING, pause: { fromMs: 2000, toMs: 3000 }, tries: 3 },
  defaultLimit: { ...NOTHING, pause: { fromMs: 2000, toMs: 3000 }, tries: 3 },
  changed: false,
  unlimited: false,
  day: { ...NO_COUNTS_SHOWN, requests: 120, refused: 3, triedAgain: 4, failed: 1, empty: 2, leftOut: 1, noTurn: 0 },
  week: { ...NO_COUNTS_SHOWN, requests: 900, refused: 21 },
  waiting: 2,
  longestWaitMs: 7400,
  pausedUntil: '2026-12-30T10:05:09.000Z',
  fetchedBy: ['main']
}
const feeds: OutsideSource = {
  id: 'feeds.example',
  named: false,
  limit: { ...NOTHING, perMinute: 30, tries: 2 },
  defaultLimit: { ...NOTHING, tries: 3 },
  changed: true,
  unlimited: false,
  day: { ...NO_COUNTS_SHOWN, requests: 40 },
  week: { ...NO_COUNTS_SHOWN, requests: 200 },
  waiting: 0,
  longestWaitMs: 0,
  pausedUntil: null,
  fetchedBy: ['main', 'alpha']
}
const list = (overrides: Partial<OutsideSources> = {}): OutsideSources => ({
  sources: [google],
  hosts: [feeds],
  hostsTotal: 1,
  fetchers: [
    {
      name: 'main',
      main: true,
      publicAddress: null,
      paused: false,
      answers: true,
      since: null,
      reads: { kind: 'all' },
      day: NO_REQUESTS
    },
    {
      name: 'alpha',
      main: false,
      publicAddress: '203.0.113.7',
      paused: false,
      answers: false,
      since: '2026-12-30T09:00:00.000Z',
      reads: { kind: 'only', sources: ['google-news'] },
      day: NO_REQUESTS
    },
    {
      name: 'beta',
      main: false,
      publicAddress: '203.0.113.9',
      paused: true,
      answers: null,
      since: null,
      reads: null,
      day: NO_REQUESTS
    }
  ],
  reachMs: 5000,
  now: '2026-12-30T10:00:00.000Z',
  ...overrides
})
const reads = (sources: OutsideSources): void => {
  mockGet.mockImplementation(() => Promise.resolve({ data: sources, response: { status: 200 } }))
}
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const card = (name: string): HTMLElement => screen.getByRole('region', { name })
const field = (within_: HTMLElement, label: string): HTMLElement =>
  within(within_).getByRole('textbox', { name: label })

beforeEach(() => {
  mockGet.mockReset()
  mockSession.mockResolvedValue(admin)
  mockAccess.mockResolvedValue(access([PERMISSION.OutsideManage]))
  reads(list())
})

describe('the page of the outside sources in the admin area (task 28.5)', () => {
  it('is in the group “Search and sources” for outside.manage and for no other permission', () => {
    const outside = adminPageAt('/outside-sources')
    expect(ADMIN_PAGES).toContain(outside)
    expect(outside.group).toBe('search')
    expect(isOpenTo(outside, [PERMISSION.OutsideManage])).toBe(true)
    expect(isOpenTo(outside, [PERMISSION.RequestsView, PERMISSION.RequestsBlock, PERMISSION.LibraryManage])).toBe(false)
  })

  it('does not exist without the permission', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsView]))
    await expect(OutsideSourcesPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows each source with its limit, its queue, its pause, its counts of 24 hours and 7 days, and who fetches it', async () => {
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const one = card('Google News')
    expect(within(one).getByText('A pause of 2 to 3 s between two requests')).toBeInTheDocument()
    expect(within(one).getByText('3 tries for a request, the first counted')).toBeInTheDocument()
    expect(within(one).getByText('2 requests wait, the longest for 7 s.')).toBeInTheDocument()
    // 10:05:09 UTC is 12:05:09 in Kyiv
    expect(within(one).getByText(/Paused for every bot until Dec 30, 2026, 12:05:09 PM/)).toBeInTheDocument()
    expect(within(one).getByText('the main server')).toBeInTheDocument()
    const counts = within(one).getByRole('table', { name: 'What the requests of google-news came to' })
    expect(within(counts).getByRole('row', { name: /^Requests 120 900$/ })).toBeInTheDocument()
    expect(
      within(counts).getByRole('row', { name: /^Refused by the site \(429 and alike\) 3 21$/ })
    ).toBeInTheDocument()
    expect(within(one).getByText('The limit of the service stands.')).toBeInTheDocument()
  })

  it('lists the hosts after the sources that have a name, and says how many more there are than it shows', async () => {
    reads(list({ hostsTotal: 140 }))
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const hosts = card('feeds.example')
    expect(within(hosts).getByText('Set by an admin.')).toBeInTheDocument()
    expect(within(hosts).getByText('At most 30 requests in a minute')).toBeInTheDocument()
    expect(within(hosts).getByText('the main server, alpha')).toBeInTheDocument()
    expect(screen.getByText('The first 1 of 140 hosts.')).toBeInTheDocument()
  })

  it('lists the fetching servers with whether they answer and what they read, and no form to change them', async () => {
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const table = screen.getByRole('table', { name: 'Fetching servers' })
    const [, main, alpha, beta] = within(table).getAllByRole('row')
    expect(main).toHaveTextContent(/Main server.*Answers.*Everything/)
    expect(alpha).toHaveTextContent(
      /alpha.*203\.0\.113\.7.*Does not answer since Dec 30, 2026, 11:00:00 AM.*Only Google News/
    )
    expect(beta).toHaveTextContent(/beta.*Paused: takes no new request.*Not asked yet.*Nothing: it has no rule yet/)
    expect(within(table).queryByRole('button')).not.toBeInTheDocument()
  })

  it('says plainly that nothing holds the requests back for a limit that is off, and offers to switch it on', async () => {
    reads(
      list({
        sources: [{ ...google, limit: { ...NOTHING, tries: 3 }, changed: true, unlimited: true, pausedUntil: null }]
      })
    )
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const one = card('Google News')
    expect(within(one).getByText(/Nothing holds the requests back/)).toBeInTheDocument()
    expect(within(one).queryByRole('button', { name: 'Switch the limit off' })).not.toBeInTheDocument()
    expect(within(one).getByRole('button', { name: 'Switch the limit on' })).toBeInTheDocument()
  })

  it('switches a limit off at one press, keeps its tries, and then says plainly that nothing holds the requests back; and switches it on to the default', async () => {
    const off: OutsideSource = {
      ...google,
      limit: { ...NOTHING, tries: 3 },
      changed: true,
      unlimited: true,
      pausedUntil: null
    }
    let answers = [off, { ...google, changed: true, pausedUntil: null }]
    const asked = stubApi({
      'PUT /api/admin/outside-sources/google-news/limit': () => json(answers.shift())
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('Google News')).getByRole('button', { name: 'Switch the limit off' }))
    expect(await within(card('Google News')).findByText(/Nothing holds the requests back/)).toBeInTheDocument()
    expect(asked[0]).toEqual({
      method: 'PUT',
      path: '/api/admin/outside-sources/google-news/limit',
      body: { pause: null, perMinute: null, perHour: null, atOnce: null, tries: 3 }
    })

    fireEvent.click(within(card('Google News')).getByRole('button', { name: 'Switch the limit on' }))
    await waitFor(() => {
      expect(within(card('Google News')).queryByText(/Nothing holds the requests back/)).not.toBeInTheDocument()
    })
    expect(asked[1]?.body).toEqual({
      pause: { fromMs: 2000, toMs: 3000 },
      perMinute: null,
      perHour: null,
      atOnce: null,
      tries: 3
    })
    answers = []
  })

  it('switches on a source whose default holds nothing back by a pause of one to two seconds', async () => {
    const off: OutsideSource = { ...feeds, limit: { ...NOTHING, tries: 2 }, unlimited: true }
    reads(list({ sources: [], hosts: [off] }))
    const asked = stubApi({
      'PUT /api/admin/outside-sources/feeds.example/limit': () => json({ ...feeds, unlimited: false })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('feeds.example')).getByRole('button', { name: 'Switch the limit on' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({
      pause: { fromMs: 1000, toMs: 2000 },
      perMinute: null,
      perHour: null,
      atOnce: null,
      tries: 2
    })
  })

  it('saves the numbers of the form, the pause in milliseconds, an empty part as off, and the tries', async () => {
    const saved: OutsideSource = {
      ...google,
      changed: true,
      limit: { pause: { fromMs: 1500, toMs: 2500 }, perMinute: 20, perHour: null, atOnce: 1, tries: 4 }
    }
    const asked = stubApi({ 'PUT /api/admin/outside-sources/google-news/limit': () => json(saved) })
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const one = card('Google News')

    fireEvent.change(field(one, 'Pause from (seconds)'), { target: { value: '1.5' } })
    fireEvent.change(field(one, 'Pause to (seconds)'), { target: { value: '2.5' } })
    fireEvent.change(field(one, 'Most requests in a minute'), { target: { value: '20' } })
    fireEvent.change(field(one, 'Most requests at once'), { target: { value: '1' } })
    fireEvent.change(field(one, 'Tries for a request'), { target: { value: '4' } })
    fireEvent.click(within(one).getByRole('button', { name: 'Save the limit' }))

    expect(await within(card('Google News')).findByText('4 tries for a request, the first counted')).toBeInTheDocument()
    expect(asked).toEqual([
      {
        method: 'PUT',
        path: '/api/admin/outside-sources/google-news/limit',
        body: { pause: { fromMs: 1500, toMs: 2500 }, perMinute: 20, perHour: null, atOnce: 1, tries: 4 }
      }
    ])
    expect(within(card('Google News')).getByText('Set by an admin.')).toBeInTheDocument()
  })

  it.each([
    ['a pause whose start is over its end', '4', '2', 'The start of the pause is over its end.'],
    [
      'a pause longer than 60 seconds',
      '1',
      '61',
      'A pause is never longer than 60 seconds, so that a slip of the hand does not stop every bot.'
    ],
    [
      'a pause with one end only',
      '1',
      '',
      'Give both ends of the pause as seconds, such as 2 and 3, or leave both empty.'
    ],
    [
      'a pause that is no number',
      '1',
      'soon',
      'Give both ends of the pause as seconds, such as 2 and 3, or leave both empty.'
    ]
  ])('refuses %s with its reason and sends nothing', async (_case, from, to, reason) => {
    const asked = stubApi({})
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const one = card('Google News')

    fireEvent.change(field(one, 'Pause from (seconds)'), { target: { value: from } })
    fireEvent.change(field(one, 'Pause to (seconds)'), { target: { value: to } })
    fireEvent.click(within(one).getByRole('button', { name: 'Save the limit' }))

    expect(await within(one).findByText(reason)).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('refuses a number of tries outside 1 to 5 and a count that is no whole number, and sends nothing', async () => {
    const asked = stubApi({})
    renderIn('en', await OutsideSourcesPage({ params: page() }))
    const one = card('Google News')

    fireEvent.change(field(one, 'Tries for a request'), { target: { value: '6' } })
    fireEvent.change(field(one, 'Most requests in an hour'), { target: { value: '2.5' } })
    fireEvent.click(within(one).getByRole('button', { name: 'Save the limit' }))

    expect(await within(one).findByText('A whole number from 1 to 5.')).toBeInTheDocument()
    expect(within(one).getByText('A whole number from 1 to 100,000, or empty.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('puts the default back, only where an admin has set a limit', async () => {
    reads(list({ sources: [google], hosts: [feeds] }))
    const asked = stubApi({
      'DELETE /api/admin/outside-sources/feeds.example/limit': () =>
        json({ ...feeds, changed: false, limit: feeds.defaultLimit, unlimited: true })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(within(card('Google News')).queryByRole('button', { name: 'Put back the default' })).not.toBeInTheDocument()
    fireEvent.click(within(card('feeds.example')).getByRole('button', { name: 'Put back the default' }))

    expect(await within(card('feeds.example')).findByText('The limit of the service stands.')).toBeInTheDocument()
    expect(asked).toEqual([
      { method: 'DELETE', path: '/api/admin/outside-sources/feeds.example/limit', body: undefined }
    ])
  })

  it('ends a pause at one press, and reads the page again when the pause had ended already', async () => {
    const asked = stubApi({
      'DELETE /api/admin/outside-sources/google-news/pause': () => json({ ...google, pausedUntil: null })
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('Google News')).getByRole('button', { name: 'End the pause' }))

    expect(await within(card('Google News')).findByText('Not paused.')).toBeInTheDocument()
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/admin/outside-sources/google-news/pause', body: undefined }])
  })

  it('reads the sources again by a button, and says so when it cannot', async () => {
    const again = list({ sources: [{ ...google, waiting: 0, longestWaitMs: 0 }] })
    let down = false
    stubApi({
      'GET /api/admin/outside-sources': () => {
        if (down) throw new TypeError('Failed to fetch')
        return json(again)
      }
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Read again' }))
    expect(await within(card('Google News')).findByText('No request waits for its turn.')).toBeInTheDocument()

    down = true
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }))
    await screen.findByRole('alert')
  })

  it('tells the admin that a change holds from the next request and reaches the other processes in 5 seconds', async () => {
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(
      screen.getByText(
        /A change holds from the next request\. A process that did not make it reads it within 5 seconds/
      )
    ).toBeInTheDocument()
  })

  it('reads in Ukrainian, with the source named as a source and the numbers in the language', async () => {
    renderIn('uk', await OutsideSourcesPage({ params: Promise.resolve({ locale: 'uk' }) }))

    expect(screen.getByRole('heading', { level: 1, name: 'Зовнішні джерела' })).toBeInTheDocument()
    const one = card('Google News')
    expect(within(one).getByText('Пауза від 2 до 3 с між двома запитами')).toBeInTheDocument()
    expect(within(one).getByRole('button', { name: 'Вимкнути ліміт' })).toBeInTheDocument()
  })

  it('says what each kind of rule lets a server read, and since when a server answers', async () => {
    reads(
      list({
        fetchers: [
          {
            name: 'main',
            main: true,
            publicAddress: null,
            paused: false,
            answers: true,
            since: null,
            reads: { kind: 'all' },
            day: NO_REQUESTS
          },
          {
            name: 'one',
            main: false,
            publicAddress: '203.0.113.1',
            paused: false,
            answers: true,
            since: '2026-12-30T09:00:00.000Z',
            reads: { kind: 'except', sources: ['google-news', 'feeds'] },
            day: NO_REQUESTS
          },
          {
            name: 'two',
            main: false,
            publicAddress: '203.0.113.2',
            paused: false,
            answers: true,
            since: null,
            reads: { kind: 'only', sources: [] },
            day: NO_REQUESTS
          },
          {
            name: 'three',
            main: false,
            publicAddress: '203.0.113.3',
            paused: false,
            answers: true,
            since: null,
            reads: { kind: 'except', sources: [] },
            day: NO_REQUESTS
          },
          {
            name: 'four',
            main: false,
            publicAddress: '203.0.113.4',
            paused: false,
            answers: true,
            since: null,
            reads: { kind: 'all' },
            day: NO_REQUESTS
          }
        ]
      })
    )
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const [, , one, two, three] = within(screen.getByRole('table', { name: 'Fetching servers' })).getAllByRole('row')
    expect(one).toHaveTextContent(
      /Answers since Dec 30, 2026, 11:00:00 AM.*Everything except Google News, Feeds and sites/
    )
    expect(two).toHaveTextContent(/Nothing: it has no rule yet/)
    expect(three).toHaveTextContent(/Everything\s*Last 24 hours0 requests, 0 refused, 0 failed$/)
  })

  it('names a pause that is fixed and every number that holds requests back', async () => {
    reads(
      list({
        sources: [
          { ...google, limit: { pause: { fromMs: 2500, toMs: 2500 }, perMinute: 5, perHour: 100, atOnce: 3, tries: 1 } }
        ]
      })
    )
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    const one = card('Google News')
    for (const line of [
      'A pause of 2.5 s between two requests',
      'At most 5 requests in a minute',
      'At most 100 requests in an hour',
      'At most 3 requests at once',
      '1 try for a request, the first counted'
    ]) {
      expect(within(one).getByText(line)).toBeInTheDocument()
    }
  })

  it('says so when no host was asked', async () => {
    reads(list({ hosts: [], hostsTotal: 0 }))
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    expect(screen.getByText('No other host was asked in the last 7 days.')).toBeInTheDocument()
  })

  it('reads the page again when the pause that it was told to end had ended already', async () => {
    const asked = stubApi({
      'DELETE /api/admin/outside-sources/google-news/pause': () =>
        json({ code: 'not_found', message: 'Not paused' }, 404),
      'GET /api/admin/outside-sources': () => json(list({ sources: [{ ...google, pausedUntil: null }] }))
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('Google News')).getByRole('button', { name: 'End the pause' }))

    expect(await within(card('Google News')).findByText('Not paused.')).toBeInTheDocument()
    expect(asked.map(({ method }) => method)).toEqual(['DELETE', 'GET'])
  })

  it('shows another refusal of the end of a pause where the admin pressed it, and keeps the pause', async () => {
    stubApi({
      'DELETE /api/admin/outside-sources/google-news/pause': () => json({ code: 'internal', message: 'x' }, 500)
    })
    renderIn('en', await OutsideSourcesPage({ params: page() }))

    fireEvent.click(within(card('Google News')).getByRole('button', { name: 'End the pause' }))

    expect(await within(card('Google News')).findByRole('alert')).toBeInTheDocument()
    expect(within(card('Google News')).getByRole('button', { name: 'End the pause' })).toBeInTheDocument()
  })
})
