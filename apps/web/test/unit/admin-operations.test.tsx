import type { Account, AdminQueues, AdminRunners, OwnAccess, Permission, RunnerBots } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import QueuesPage from '../../src/app/[locale]/admin/queues/page'
import RunnersPage from '../../src/app/[locale]/admin/runners/page'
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
  usePathname: () => '/en/admin/queues',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: mockRefresh, prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ID = '00000000-0000-4000-8000-0000000000b1'
const ann = { id: ID, email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: 'Europe/Kyiv' } as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

const job = (
  id: string,
  failedAt: string | null = '2026-12-19T10:00:00.000Z'
): AdminQueues['queues'][number]['jobs'][number] => ({
  queue: 'default.search',
  id,
  botId: null,
  runId: null,
  reason: `broken ${id}`,
  failedAt
})
const figures = { waiting: 0, active: 0, delayed: 0, runners: 1 }
const queues: AdminQueues = {
  reachable: true,
  queues: [
    { name: 'default.runs', ...figures, failed: 0, jobs: [] },
    { name: 'default.search', ...figures, waiting: 2, failed: 2, jobs: [job('job-1'), job('job-2')] },
    { name: 'default.writing', ...figures, failed: 150, jobs: [job('job-3')] }
  ]
}

describe('the page of the queues', () => {
  beforeEach(() => {
    mockSession.mockResolvedValue(ann)
    mockAccess.mockResolvedValue(access([PERMISSION.QueuesManage]))
    mockRefresh.mockClear()
    mockGet.mockResolvedValue({ data: queues, response: { status: 200 } })
  })

  it('does not exist without queues.manage', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.DashboardView]))
    await expect(QueuesPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows every queue with its figures, and the failed jobs of the queues that have some, with how many there are', async () => {
    renderIn('en', await QueuesPage({ params: page() }))

    const table = screen.getByRole('table', { name: 'The queues of the service' })
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    expect(within(table).getByText('default.writing')).toBeInTheDocument()
    expect(screen.getByText('2 failed jobs.')).toBeInTheDocument()
    expect(screen.getByText('The newest 1 of 150 failed jobs.')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'The failed jobs of default.search' })).toHaveTextContent('broken job-2')
    expect(screen.queryByRole('table', { name: 'The failed jobs of default.runs' })).not.toBeInTheDocument()
  })

  it('says when no queue holds a failed job, and when the queue server does not answer', async () => {
    mockGet.mockResolvedValue({ data: { ...queues, queues: [queues.queues[0]] }, response: { status: 200 } })
    renderIn('en', await QueuesPage({ params: page() }))
    expect(screen.getByText('No queue holds a failed job.')).toBeInTheDocument()

    mockGet.mockResolvedValue({ data: { reachable: false, queues: [] }, response: { status: 200 } })
    renderIn('en', await QueuesPage({ params: page() }))
    expect(screen.getByText(/The queue server does not answer/)).toBeInTheDocument()
  })

  it('retries all the failed jobs of a queue after a second press, and says how many', async () => {
    const requests = stubApi({ 'POST /api/admin/queues/retry-all': () => json({ count: 2 }) })
    renderIn('en', await QueuesPage({ params: page() }))

    press('Retry all the failed jobs of default.search')
    expect(requests).toHaveLength(0)
    press('Confirm retrying all the failed jobs of default.search')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('2 jobs tried again.')
    })
    expect(requests.map((request) => request.body)).toEqual([{ queue: 'default.search' }])
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('drops all of them after a second press, lets the first be taken back, and tells a refusal', async () => {
    const requests = stubApi({ 'POST /api/admin/queues/drop-all': () => refusal('not_found', 404) })
    renderIn('en', await QueuesPage({ params: page() }))

    press('Drop all the failed jobs of default.search')
    expect(
      screen.getByRole('button', { name: 'Confirm dropping all the failed jobs of default.search' })
    ).toBeInTheDocument()
    press('Cancel')
    expect(screen.queryByRole('button', { name: /^Confirm/ })).not.toBeInTheDocument()

    press('Drop all the failed jobs of default.search')
    press('Confirm dropping all the failed jobs of default.search')
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })
    expect(requests).toHaveLength(1)
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('says how many jobs a drop took, one job in the singular', async () => {
    stubApi({ 'POST /api/admin/queues/drop-all': () => json({ count: 1 }) })
    renderIn('en', await QueuesPage({ params: page() }))

    press('Drop all the failed jobs of default.writing')
    press('Confirm dropping all the failed jobs of default.writing')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('1 job dropped.')
    })
  })

  it('retries and drops one job of the list, as the dashboard does', async () => {
    const requests = stubApi({
      'POST /api/admin/queues/retry-job': () => json({ done: true }),
      'POST /api/admin/queues/drop-job': () => json({ done: true })
    })
    renderIn('en', await QueuesPage({ params: page() }))

    press('Retry the job job-1')
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(1)
    })
    press('Drop the job job-2')
    press('Confirm the drop of the job job-2')
    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalledTimes(2)
    })
    expect(requests.map((request) => request.path)).toEqual([
      '/api/admin/queues/retry-job',
      '/api/admin/queues/drop-job'
    ])
  })
})

const group = (name: string, up: boolean, active: number, paused = 0): AdminRunners['groups'][number] => ({
  group: name,
  up,
  bots: { active, paused },
  queues: up ? [{ name: `${name}.runs`, waiting: 0, active: 0, delayed: 0, failed: 1, runners: 1 }] : []
})
const runners: AdminRunners = { reachable: true, groups: [group('default', true, 2, 1), group('edge', false, 3)] }
const bot = (index: number, owner: boolean): RunnerBots['bots'][number] => ({
  id: `00000000-0000-4000-8000-00000000010${String(index)}`,
  name: `Bot ${String(index)}`,
  state: index === 2 ? 'paused' : 'active',
  owner: owner ? { id: ID, email: `owner${String(index)}@example.com` } : null
})

describe('the page of the runner groups', () => {
  beforeEach(() => {
    mockSession.mockResolvedValue(ann)
    mockAccess.mockResolvedValue(access([PERMISSION.RunnersManage, PERMISSION.UsersView, PERMISSION.BotsView]))
    mockRefresh.mockClear()
    mockGet.mockResolvedValue({ data: runners, response: { status: 200 } })
  })

  it('does not exist without runners.manage', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.QueuesManage]))
    await expect(RunnersPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows each group with its runner up or down, its bots by state and its queues, and tells a group whose bots wait', async () => {
    renderIn('en', await RunnersPage({ params: page() }))

    expect(screen.getByRole('img', { name: 'A runner takes its runs' })).toHaveTextContent('🟢')
    expect(screen.getByRole('img', { name: 'No runner takes its runs' })).toHaveTextContent('🔴')
    expect(screen.getByText('2 active bots, 1 paused.')).toBeInTheDocument()
    expect(screen.getByText('3 active bots, 0 paused.')).toBeInTheDocument()
    expect(
      screen.getByText('The runs of the active bots of edge wait until a runner of this group starts.')
    ).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'The queues of the group default' })).toHaveTextContent('default.runs')
    expect(screen.queryByRole('table', { name: 'The queues of the group edge' })).not.toBeInTheDocument()
  })

  it('says that the queue server does not answer', async () => {
    mockGet.mockResolvedValue({
      data: { reachable: false, groups: [group('default', false, 0)] },
      response: { status: 200 }
    })
    renderIn('en', await RunnersPage({ params: page() }))

    expect(screen.getByText(/The queue server does not answer/)).toBeInTheDocument()
    expect(screen.queryByText(/wait until a runner/)).not.toBeInTheDocument()
  })

  it('opens the bots of a group a page at a time, linking a bot for who may open it and naming the owners', async () => {
    const pages = [
      { bots: [bot(1, true), bot(2, true)], next: { createdAt: '2026-12-01T00:00:00.000Z', id: ID } },
      { bots: [bot(3, true)], next: null }
    ]
    const requests = stubApi({ 'POST /api/admin/runners/default/bots/search': () => json(pages.shift()) })
    renderIn('en', await RunnersPage({ params: page() }))

    press('Show the bots of default')
    const table = await screen.findByRole('table', { name: 'The bots of the group default' })
    expect(within(table).getByRole('link', { name: 'Bot 1' })).toHaveAttribute(
      'href',
      `/en/admin/bots/${bot(1, true).id}`
    )
    expect(within(table).getByText('owner2@example.com')).toBeInTheDocument()
    expect(within(table).getByText('Paused')).toBeInTheDocument()

    press('Show more')
    await waitFor(() => {
      expect(within(table).getByText('Bot 3')).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    expect(requests.map((request) => request.body)).toEqual([
      {},
      { after: { createdAt: '2026-12-01T00:00:00.000Z', id: ID } }
    ])

    // Hidden and shown again without asking again
    press('Hide the bots of default')
    expect(screen.queryByRole('table', { name: 'The bots of the group default' })).not.toBeInTheDocument()
    press('Show the bots of default')
    expect(screen.getByRole('table', { name: 'The bots of the group default' })).toBeInTheDocument()
  })

  it('shows no owner and no link to an admin who may see neither the users nor the bots, and says when a group has no bot', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RunnersManage]))
    stubApi({
      'POST /api/admin/runners/default/bots/search': () => json({ bots: [bot(1, false)], next: null }),
      'POST /api/admin/runners/edge/bots/search': () => json({ bots: [], next: null })
    })
    renderIn('en', await RunnersPage({ params: page() }))

    press('Show the bots of default')
    const table = await screen.findByRole('table', { name: 'The bots of the group default' })
    expect(within(table).queryByRole('link')).not.toBeInTheDocument()
    expect(within(table).getByText('Bot 1')).toBeInTheDocument()
    expect(within(table).getByText('—')).toBeInTheDocument()

    press('Show the bots of edge')
    expect(await screen.findByText('No bot is in this group.')).toBeInTheDocument()
  })

  it('tells a refusal to open the bots of a group', async () => {
    stubApi({ 'POST /api/admin/runners/default/bots/search': () => refusal('not_found', 404) })
    renderIn('en', await RunnersPage({ params: page() }))

    press('Show the bots of default')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('moves a bot to another group, and takes it from the list', async () => {
    const requests = stubApi({
      'POST /api/admin/runners/default/bots/search': () => json({ bots: [bot(1, true), bot(2, true)], next: null }),
      [`PUT /api/admin/runners/bots/${bot(1, true).id}`]: () => json({ group: 'edge', before: 'default' })
    })
    renderIn('en', await RunnersPage({ params: page() }))
    press('Show the bots of default')
    const table = await screen.findByRole('table', { name: 'The bots of the group default' })
    const row = within(table).getAllByRole('row')[1] as HTMLElement

    // The group it is in already is no move; a bad name is refused before it is sent
    expect(within(row).getByRole('button', { name: 'Move' })).toBeDisabled()
    fireEvent.change(within(row).getByLabelText(/^The group to move /), { target: { value: 'default' } })
    expect(within(row).getByRole('button', { name: 'Move' })).toBeDisabled()
    fireEvent.change(within(row).getByLabelText(/^The group to move /), { target: { value: 'Not.A.Group' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Move' }))
    expect(await within(row).findByText(/A group’s name has lower-case letters/)).toBeInTheDocument()

    fireEvent.change(within(row).getByLabelText(/^The group to move /), { target: { value: 'edge' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Move' }))
    await waitFor(() => {
      expect(within(table).queryByText('Bot 1')).not.toBeInTheDocument()
    })
    expect(within(table).getByText('Bot 2')).toBeInTheDocument()
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    expect(requests.at(-1)).toMatchObject({ method: 'PUT', body: { group: 'edge' } })
  })

  it('tells a refusal to move a bot and keeps it in the list', async () => {
    stubApi({
      'POST /api/admin/runners/default/bots/search': () => json({ bots: [bot(1, true)], next: null }),
      [`PUT /api/admin/runners/bots/${bot(1, true).id}`]: () => refusal('not_found', 404)
    })
    renderIn('en', await RunnersPage({ params: page() }))
    press('Show the bots of default')
    const table = await screen.findByRole('table', { name: 'The bots of the group default' })
    const row = within(table).getAllByRole('row')[1] as HTMLElement

    fireEvent.change(within(row).getByLabelText(/^The group to move /), { target: { value: 'edge' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Move' }))

    expect(await within(row).findByRole('alert')).toBeInTheDocument()
    expect(within(table).getByText('Bot 1')).toBeInTheDocument()
    expect(mockRefresh).not.toHaveBeenCalled()
  })
})
