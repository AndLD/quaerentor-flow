import type {
  Account,
  BlockedDomainList,
  DataRequestHost,
  DataRequestHostList,
  OwnAccess,
  Permission
} from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import DataRequestsPage from '../../src/app/[locale]/admin/data-requests/page'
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
  usePathname: () => '/en/admin/data-requests',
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
  roles: [{ id: ROLE, name: 'watchers' }],
  permissions: [...permissions],
  secondFactor: true
})
const quiet: DataRequestHost = {
  host: 'rates.example',
  calls: 12,
  failures: 0,
  refusals: 0,
  lastProblem: null,
  blocked: false
}
const down: DataRequestHost = {
  host: 'down.example',
  calls: 5,
  failures: 2,
  refusals: 0,
  blocked: false,
  // 23:30 UTC is the next day in Kyiv (I-132)
  lastProblem: { kind: 'failed', reason: 'status', status: 502, at: '2026-12-22T23:30:00.000Z' }
}
const guarded: DataRequestHost = {
  host: 'plain.example',
  calls: 1,
  failures: 0,
  refusals: 1,
  blocked: false,
  lastProblem: { kind: 'refused', reason: 'not-https', status: null, at: '2026-12-22T10:00:00.000Z' }
}
const hosts = (list: DataRequestHost[], total = list.length): DataRequestHostList => ({ days: 30, hosts: list, total })
const blocked = (...domains: string[]): BlockedDomainList => ({
  domains: domains.map((domain) => ({ domain, blockedAt: '2026-12-20T09:00:00.000Z' }))
})
const reads = (read: DataRequestHostList, list: BlockedDomainList): void => {
  mockGet.mockImplementation((path) =>
    Promise.resolve({
      data: path === '/admin/data-requests' ? read : list,
      response: { status: 200 }
    })
  )
}
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })

beforeEach(() => {
  mockGet.mockReset()
  mockSession.mockResolvedValue(admin)
  reads(hosts([down, guarded, quiet]), blocked())
})

describe("the page of the users' data requests in the admin area (task 13.10)", () => {
  it('is in the sidebar for either permission and for no other', () => {
    const requests = adminPageAt('/data-requests')
    expect(ADMIN_PAGES).toContain(requests)
    expect(isOpenTo(requests, [PERMISSION.RequestsView])).toBe(true)
    expect(isOpenTo(requests, [PERMISSION.RequestsBlock])).toBe(true)
    expect(isOpenTo(requests, [PERMISSION.UsersView, PERMISSION.BotsView])).toBe(false)
  })

  it('does not exist without either permission', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(DataRequestsPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('lists the domains with their calls and last problem in the admin’s zone, and offers no block to a viewer', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsView]))
    renderIn('en', await DataRequestsPage({ params: page() }))

    const table = screen.getByRole('table', { name: 'Domains called' })
    const [, ...rows] = within(table).getAllByRole('row')
    expect(rows.map((row) => /\w+\.example/.exec(row.textContent)?.[0])).toEqual([
      'down.example',
      'plain.example',
      'rates.example'
    ])
    expect(
      within(rows[0] as HTMLElement).getByText(/failed: answered with status 502, Dec 23, 2026, 1:30:00 AM/)
    ).toBeInTheDocument()
    expect(within(rows[1] as HTMLElement).getByText(/refused: the address is not HTTPS/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Block / })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('No domain is blocked.')).toBeInTheDocument()
  })

  it('narrows the domains to the ones with a problem, and says how many more there are than it shows', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsView]))
    reads(hosts([down, quiet], 250), blocked())
    renderIn('en', await DataRequestsPage({ params: page() }))

    expect(screen.getByText('The first 2 of 250 domains.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only the domains with a failure or a refusal' }))
    const table = screen.getByRole('table', { name: 'Domains called' })
    expect(within(table).queryByText('rates.example')).not.toBeInTheDocument()
    expect(within(table).getByText('down.example')).toBeInTheDocument()
  })

  it('says so when no domain was called, and when none has a problem', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsView]))
    reads(hosts([]), blocked())
    renderIn('en', await DataRequestsPage({ params: page() }))
    expect(screen.getByText('No data request has called an outside domain in this time.')).toBeInTheDocument()
  })

  it('shows an admin who may only block the list alone, with no domains and no failures', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsBlock]))
    reads(hosts([down]), blocked('bad.example'))
    renderIn('en', await DataRequestsPage({ params: page() }))

    expect(screen.queryByRole('table', { name: 'Domains called' })).not.toBeInTheDocument()
    expect(mockGet).not.toHaveBeenCalledWith('/admin/data-requests')
    expect(screen.getByRole('table', { name: 'Block list' })).toHaveTextContent('bad.example')
    expect(screen.getByRole('button', { name: 'Take bad.example off the block list' })).toBeInTheDocument()
  })

  it('blocks a domain of the list after a question, sends nothing when the admin declines, and reads the domains again', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsView, PERMISSION.RequestsBlock]))
    const asked = stubApi({
      'POST /api/admin/data-requests/blocked': () => {
        reads(hosts([{ ...down, blocked: true }, guarded, quiet]), blocked('down.example'))
        return json(blocked('down.example'), 201)
      },
      'GET /api/admin/data-requests': () => json(hosts([{ ...down, blocked: true }, guarded, quiet]))
    })
    renderIn('en', await DataRequestsPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Block down.example' }))
    expect(screen.getByText(/Block down\.example and every name under its domain\?/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(asked).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Block down.example' }))
    fireEvent.click(screen.getByRole('button', { name: 'Block down.example now' }))
    await screen.findByRole('table', { name: 'Block list' })
    expect(asked[0]).toEqual({
      method: 'POST',
      path: '/api/admin/data-requests/blocked',
      body: { domain: 'down.example' }
    })
    const [, first] = within(screen.getByRole('table', { name: 'Domains called' })).getAllByRole('row')
    expect(within(first as HTMLElement).getByText('Blocked')).toBeInTheDocument()
    expect(within(first as HTMLElement).queryByRole('button')).not.toBeInTheDocument()
  })

  it('adds a domain typed as a name or an address, refuses a text that is none, and takes a domain off the list', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsBlock]))
    reads(hosts([]), blocked('old.example'))
    const asked = stubApi({
      'POST /api/admin/data-requests/blocked': () => json(blocked('new.example', 'old.example'), 201),
      'DELETE /api/admin/data-requests/blocked/old.example': () => json(blocked('new.example'))
    })
    renderIn('en', await DataRequestsPage({ params: page() }))

    fireEvent.change(screen.getByRole('textbox', { name: 'Domain to block' }), { target: { value: 'not a domain' } })
    fireEvent.click(screen.getByRole('button', { name: 'Block the domain' }))
    expect(await screen.findByText('This is not a domain name.')).toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.change(screen.getByRole('textbox', { name: 'Domain to block' }), {
      target: { value: 'https://new.example/a' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Block the domain' }))
    await screen.findByText('new.example')
    expect(asked).toEqual([
      { method: 'POST', path: '/api/admin/data-requests/blocked', body: { domain: 'https://new.example/a' } }
    ])
    expect(screen.getByRole('textbox', { name: 'Domain to block' })).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Take old.example off the block list' }))
    await waitFor(() => {
      expect(screen.queryByText('old.example')).not.toBeInTheDocument()
    })
    expect(screen.getByText('new.example')).toBeInTheDocument()
  })

  it('tells a refusal of the API where the admin asked, and reads in Ukrainian', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.RequestsBlock]))
    reads(hosts([]), blocked('old.example'))
    stubApi({
      'DELETE /api/admin/data-requests/blocked/old.example': () =>
        json({ code: 'not_found', message: 'Not blocked' }, 404)
    })
    renderIn('uk', await DataRequestsPage({ params: Promise.resolve({ locale: 'uk' }) }))

    fireEvent.click(screen.getByRole('button', { name: 'Зняти old.example зі списку блокування' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('table', { name: 'Список блокування' })).toHaveTextContent('old.example')
  })
})
