import type { Account, AdminDashboard, FunnelWeek, OwnAccess, Permission, UsageSeries } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import DashboardPage from '../../src/app/[locale]/admin/dashboard/page'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockRefresh = jest.fn()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/dashboard',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: mockRefresh, prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ID = '00000000-0000-4000-8000-0000000000b1'
const ann = {
  id: ID,
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const dashboard: AdminDashboard = {
  services: [
    { service: 'database', group: null, up: true },
    { service: 'runner', group: 'default', up: false }
  ],
  runs: {
    total: 4,
    failed: 1,
    failures: [
      {
        runId: ID,
        botId: ID,
        botName: 'News',
        ownerEmail: null,
        state: 'failed',
        error: 'the model is down',
        at: '2026-12-19T10:00:00.000Z'
      }
    ]
  },
  queues: [{ name: 'default.search', waiting: 1, active: 0, delayed: 2, failed: 1, runners: 1 }],
  deadLetters: [
    {
      queue: 'default.search',
      id: 'job-1',
      botId: null,
      runId: null,
      reason: 'broken',
      failedAt: '2026-12-19T23:30:00.000Z'
    }
  ],
  usage: [
    { resource: 'databaseStorage', used: 512 * 1024 * 1024, limit: 1024 * 1024 * 1024 },
    { resource: 'queueMemory', used: 1024 * 1024, limit: null }
  ],
  topicRefusals: {
    counts: [{ kind: 'sales', refused: 3, reported: 1 }],
    reports: [{ userId: '00000000-0000-4000-8000-000000000009', kind: 'sales', reportedAt: '2026-12-19T11:00:00.000Z' }]
  }
}
const quiet: AdminDashboard = {
  services: [],
  runs: { total: 0, failed: 0, failures: [] },
  queues: [],
  deadLetters: [],
  usage: [],
  topicRefusals: { counts: [], reports: [] }
}
const letters = (count: number): AdminDashboard['deadLetters'] =>
  Array.from({ length: count }, (_, index) => ({
    queue: 'default.search',
    id: `job-${String(index + 1)}`,
    botId: null,
    runId: null,
    reason: `broken ${String(index + 1)}`,
    failedAt: `2026-12-19T10:0${String(index)}:00.000Z`
  }))
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const resources = {
  keys: [],
  bot: { okAt: null, badAt: null, reason: null },
  testDays: [],
  funnel: [],
  limits: {
    perUser: 5,
    perUserADay: 3,
    serviceADay: 40,
    startedPerUserADay: 6,
    perAddressADay: 5,
    keptForNewcomers: 15,
    judgementsPerUserADay: 10,
    ideasPerUserADay: 10,
    ideasADay: 60,
    widerPerUser: 2,
    widerADay: 5
  }
}
const MEGABYTE = 1024 * 1024
const series: UsageSeries = {
  span: 'hour',
  pointSeconds: 10,
  until: 1_797_854_400,
  times: [1_797_854_380, 1_797_854_390, 1_797_854_400],
  figures: [
    { resource: 'databaseStorage', limit: 1024 * MEGABYTE, values: [510 * MEGABYTE, 511 * MEGABYTE, 512 * MEGABYTE] },
    { resource: 'queueMemory', limit: null, values: [MEGABYTE, null, 2 * MEGABYTE] },
    { resource: 'memory', limit: 1000 * MEGABYTE, values: [null, null, null] },
    { resource: 'disk', limit: 100 * MEGABYTE, values: [10 * MEGABYTE, 10 * MEGABYTE, 10 * MEGABYTE] }
  ]
}
const step = (name: string, reached: number): FunnelWeek['steps'][number] => ({
  step: name as FunnelWeek['steps'][number]['step'],
  reached,
  stopped: 0,
  medianMinutes: 5
})
const weeks: FunnelWeek[] = [
  { week: '2026-12-14', signedUp: 7, steps: [step('opened', 6), step('post-seen', 3)] },
  { week: '2026-12-07', signedUp: 2, steps: [step('opened', 2)] }
]
const readsWith = (read: AdminDashboard, funnel: FunnelWeek[] = []): void => {
  mockGet.mockImplementation((path: string) => {
    const data =
      path === '/admin/service' ? { ...resources, funnel } : path.startsWith('/admin/dashboard/usage') ? series : read
    return Promise.resolve({ data, response: { status: 200 } })
  })
}
const reads = (read: AdminDashboard): void => {
  readsWith(read)
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(
    access([PERMISSION.DashboardView, PERMISSION.QueuesManage, PERMISSION.BotsView, PERMISSION.RunsView])
  )
  mockRefresh.mockClear()
  reads(dashboard)
})

describe('the dashboard of the admin area', () => {
  it('does not exist without dashboard.view', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(DashboardPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows the services, the failed run with a way to it, the queues, the dead letter and the use', async () => {
    renderIn('en', await DashboardPage({ params: page() }))

    expect(screen.getByText('Runner of the group default')).toBeInTheDocument()
    // The state of a service is a circle, named by its word
    expect(screen.getByRole('img', { name: 'does not answer' })).toHaveTextContent('🔴')
    expect(screen.getByRole('img', { name: 'does not answer' })).toHaveAttribute('title', 'does not answer')
    expect(screen.getByRole('img', { name: 'works' })).toHaveTextContent('🟢')
    expect(screen.queryByText('works')).not.toBeInTheDocument()
    expect(screen.getByText('Runs today: 4, failed: 1.')).toBeInTheDocument()
    // The times in the admin's zone, two hours ahead of UTC: the failed job's is already the next day
    expect(screen.getByText('Dec 20, 2026, 1:30 AM GMT+2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dec 19, 2026, 12:00 PM GMT+2' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${ID}/runs/${ID}`
    )
    expect(screen.getByText('the model is down')).toBeInTheDocument()
    expect(screen.getByText('broken')).toBeInTheDocument()
    // Each figure against its limit, with the value of now in words
    expect(screen.getByText('Now: 512 MB of 1,024 MB (50%)')).toBeInTheDocument()
    expect(screen.getByText('Now: 2 MB, no limit')).toBeInTheDocument()
    expect(screen.getByText('No sample yet.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Database storage .* over Hour: Now: 512 MB/ })).toBeInTheDocument()
  })

  describe('the table of the queues, folded by default (I-187)', () => {
    const queueRow = (
      name: string,
      figures: Partial<AdminDashboard['queues'][number]> = {}
    ): AdminDashboard['queues'][number] => ({
      name,
      waiting: 0,
      active: 0,
      delayed: 0,
      failed: 0,
      runners: 1,
      ...figures
    })
    const heading = (): HTMLElement => screen.getByRole('heading', { name: /^Queues/ })
    const withQueues = async (queues: AdminDashboard['queues']): Promise<void> => {
      reads({ ...dashboard, queues })
      renderIn('en', await DashboardPage({ params: page() }))
    }

    it('opens folded, and opens and folds again by a press of its heading', async () => {
      renderIn('en', await DashboardPage({ params: page() }))

      const button = within(heading()).getByRole('button')
      expect(button).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('table', { name: 'The queues and their jobs' })).not.toBeInTheDocument()

      fireEvent.click(button)
      expect(button).toHaveAttribute('aria-expanded', 'true')
      const table = screen.getByRole('table', { name: 'The queues and their jobs' })
      expect(within(table).getByText('default.search')).toBeInTheDocument()
      expect(within(table).getByRole('columnheader', { name: 'Runners' })).toBeInTheDocument()

      fireEvent.click(button)
      expect(button).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('table', { name: 'The queues and their jobs' })).not.toBeInTheDocument()
    })

    it('is a button that the keyboard reaches and presses, and it controls the table', async () => {
      renderIn('en', await DashboardPage({ params: page() }))

      const button = within(heading()).getByRole('button')
      // A native button of no form: Tab focuses it, and Enter and Space press it as a click
      expect(button.tagName).toBe('BUTTON')
      expect(button).toHaveAttribute('type', 'button')
      expect(button).not.toHaveAttribute('tabindex', '-1')
      button.focus()
      expect(button).toHaveFocus()
      expect(document.getElementById(button.getAttribute('aria-controls') ?? '')).toHaveAttribute('hidden')
    })

    it('says in one line, folded, that failed jobs wait: the count over all queues', async () => {
      await withQueues([queueRow('a', { failed: 2 }), queueRow('b', { failed: 1 }), queueRow('c')])

      expect(heading()).toHaveTextContent('Queues · 3 failed jobs')
      expect(heading()).not.toHaveTextContent('no runner')
      expect(screen.queryByRole('table', { name: 'The queues and their jobs' })).not.toBeInTheDocument()
    })

    it('says in one line, folded, that no runner takes a queue, naming it', async () => {
      await withQueues([queueRow('a', { runners: 0 }), queueRow('b'), queueRow('c', { runners: 0, waiting: 4 })])

      expect(heading()).toHaveTextContent('Queues · no runner takes: a, c')
      expect(heading()).not.toHaveTextContent('failed')
    })

    it('says both alarms together, and the queue server that does not answer', async () => {
      await withQueues([queueRow('a', { failed: 1, runners: 0 })])
      expect(heading()).toHaveTextContent('Queues · 1 failed job; no runner takes: a')

      reads({ ...dashboard, queues: [] })
      renderIn('en', await DashboardPage({ params: page() }))
      expect(screen.getAllByRole('heading', { name: /^Queues/ })[1]).toHaveTextContent(
        'Queues · The queue server does not answer.'
      )
    })

    it('says that nothing needs attention when no queue fails and every queue is taken', async () => {
      await withQueues([queueRow('a', { waiting: 3, active: 1 }), queueRow('b')])

      expect(heading()).toHaveTextContent('Queues · 2 queues, nothing needs attention')
    })
  })

  describe('the weeks of the first setup, folded by default (I-187)', () => {
    it('folds each week, shows its main number, and opens its table by a press', async () => {
      readsWith(dashboard, weeks)
      renderIn('en', await DashboardPage({ params: page() }))

      const first = screen.getByRole('heading', { name: 'Week of 2026-12-14 · 7 signed up' })
      const second = screen.getByRole('heading', { name: 'Week of 2026-12-07 · 2 signed up' })
      expect(screen.queryByRole('table', { name: /^Week of/ })).not.toBeInTheDocument()

      fireEvent.click(within(first).getByRole('button'))
      const table = screen.getByRole('table', { name: 'Week of 2026-12-14: 7 signed up' })
      expect(within(table).getByText('Saw the post')).toBeInTheDocument()
      // The other week stays folded
      expect(within(second).getByRole('button')).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('table', { name: 'Week of 2026-12-07: 2 signed up' })).not.toBeInTheDocument()
    })

    it('says that there is no sign-up as before', async () => {
      renderIn('en', await DashboardPage({ params: page() }))

      expect(screen.getByText('No sign-up in the last 8 weeks.')).toBeInTheDocument()
    })
  })

  it('shows a run that reached no channel with no error text, and a reported refusal with no user', async () => {
    const [failed] = dashboard.runs.failures
    const undelivered = failed && {
      ...failed,
      state: 'not_delivered' as const,
      error: null,
      runId: '00000000-0000-4000-8000-0000000000c1'
    }
    reads({
      ...dashboard,
      runs: { ...dashboard.runs, failures: undelivered ? [undelivered] : [] },
      topicRefusals: {
        ...dashboard.topicRefusals,
        reports: dashboard.topicRefusals.reports.map((report) => ({ ...report, userId: null }))
      }
    })
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView, PERMISSION.UsersView]))
    renderIn('en', await DashboardPage({ params: page() }))

    const runs = screen.getByRole('table', { name: 'Failed runs' })
    expect(within(runs).getByText('Not delivered')).toBeInTheDocument()
    expect(within(runs).getAllByText('—').length).toBeGreaterThan(0)
    const reports = screen.getByRole('table', { name: 'Refusals reported as wrong' })
    expect(within(reports).queryByRole('link')).not.toBeInTheDocument()
  })

  it('counts the refused topics by kind and leads from a reported refusal to its user', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView, PERMISSION.UsersView]))
    reads(dashboard)
    renderIn('en', await DashboardPage({ params: page() }))

    const counted = screen.getByRole('table', { name: 'Refused topics by kind' })
    expect(counted).toHaveTextContent('Sale of drugs or weapons')
    const reports = screen.getByRole('table', { name: 'Refusals reported as wrong' })
    expect(within(reports).getByRole('link')).toHaveAttribute(
      'href',
      '/en/admin/users/00000000-0000-4000-8000-000000000009'
    )
  })

  it('gives a viewer no way to a run and no action on a job, and says when there is nothing', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView]))
    renderIn('en', await DashboardPage({ params: page() }))
    expect(screen.queryByRole('link', { name: /Dec 19, 2026/ })).not.toBeInTheDocument()
    // The buttons of the charts' spans are for any viewer; a job has none
    expect(screen.queryByRole('button', { name: /^(Retry|Drop) the job/ })).not.toBeInTheDocument()

    reads(quiet)
    renderIn('en', await DashboardPage({ params: page() }))
    expect(screen.getByText('No run failed today.')).toBeInTheDocument()
    expect(screen.getByText('No failed job.')).toBeInTheDocument()
    expect(screen.getByText('The queue server does not answer.')).toBeInTheDocument()
  })

  it('retries a job, drops one after a confirmation, and tells a refusal', async () => {
    const requests = stubApi({
      'POST /api/admin/queues/retry-job': () => refusal('not_found', 404),
      'POST /api/admin/queues/drop-job': () => json({ done: true })
    })
    renderIn('en', await DashboardPage({ params: page() }))

    press('Retry the job job-1')
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
    press('Drop the job job-1')
    expect(requests).toHaveLength(1)
    press('Confirm the drop of the job job-1')
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1)
    })
    expect(requests.map((request) => request.body)).toEqual([
      { queue: 'default.search', id: 'job-1' },
      { queue: 'default.search', id: 'job-1' }
    ])
  })

  it('shows the newest five failed jobs with how many there are, opens the rest and closes them again', async () => {
    const requests = stubApi({ 'POST /api/admin/queues/retry-job': () => json({ done: true }) })
    reads({ ...dashboard, deadLetters: letters(7) })
    renderIn('en', await DashboardPage({ params: page() }))

    const table = (): HTMLElement => screen.getByRole('table', { name: 'The failed jobs of the queues' })
    // The newest first: job-7 failed last, job-1 and job-2 are behind the button
    expect(within(table()).getAllByRole('row')).toHaveLength(6)
    expect(within(table()).getByText('job-7')).toBeInTheDocument()
    expect(within(table()).queryByText('job-2')).not.toBeInTheDocument()
    expect(screen.getByText('Showing 5 of 7.')).toBeInTheDocument()

    press('Show all 7')
    expect(within(table()).getAllByRole('row')).toHaveLength(8)
    expect(screen.getByText('Showing 7 of 7.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show only the newest 5' })).toHaveAttribute('aria-expanded', 'true')
    // A job that the button opened is retried like the others
    press('Retry the job job-1')
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1)
    })
    expect(requests.map((request) => request.body)).toEqual([{ queue: 'default.search', id: 'job-1' }])

    press('Show only the newest 5')
    expect(within(table()).getAllByRole('row')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: 'Retry the job job-1' })).not.toBeInTheDocument()
  })

  it('has no button for five failed jobs or fewer', async () => {
    reads({ ...dashboard, deadLetters: letters(5) })
    renderIn('en', await DashboardPage({ params: page() }))

    expect(
      within(screen.getByRole('table', { name: 'The failed jobs of the queues' })).getAllByRole('row')
    ).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /Show/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument()
  })

  it('puts a failed job with no time of failure last, behind the button', async () => {
    reads({
      ...dashboard,
      deadLetters: letters(6).map((letter, index) =>
        index === 0 ? { ...letter, id: 'job-undated', failedAt: null } : letter
      )
    })
    renderIn('en', await DashboardPage({ params: page() }))

    expect(screen.queryByText('job-undated')).not.toBeInTheDocument()
    press('Show all 6')
    const rows = within(screen.getByRole('table', { name: 'The failed jobs of the queues' })).getAllByRole('row')
    expect(rows.at(-1)).toHaveTextContent('job-undated')
    expect(rows.at(-1)).toHaveTextContent('—')
  })
})
