import type { Account, AuditList, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import AuditPage from '../../src/app/[locale]/admin/audit/page'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockPost = jest.fn<Promise<unknown>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ POST: (path: string) => mockPost(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/audit',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ID = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const ann = {
  id: ID,
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  // A zone that is not UTC, by the old name a browser may still give: every time and date is written in it (I-132)
  timeZone: 'Europe/Kiev'
} as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ID, name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const entry = (id: string, rest: Partial<AuditList['entries'][number]> = {}): AuditList['entries'][number] => ({
  id,
  at: '2026-12-19T10:00:00.000Z',
  actor: { id: ID, email: 'admin@example.com' },
  action: 'user.block',
  target: { type: 'user', id: OTHER, email: 'bob@example.com' },
  change: {},
  ...rest
})
const list = (entries: AuditList['entries'], next: AuditList['next'] = null): AuditList => ({ entries, next })
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })

const reads = (first: AuditList): void => {
  mockPost.mockResolvedValue({ data: first, response: { status: 200 } })
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.AuditView]))
  reads(list([entry(ID)]))
})

describe('the audit log page', () => {
  it('writes the time of an entry in the admin’s zone, to the second, and names the zone (I-132)', async () => {
    reads(list([entry(ID, { at: '2026-12-19T22:30:15.000Z' })]))
    renderIn('en', await AuditPage({ params: page() }))

    expect(screen.getByText('Dec 20, 2026, 12:30:15 AM GMT+2')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'When' })).toBeInTheDocument()
  })

  it('does not exist without audit.view', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(AuditPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('shows who did what, to which object, and what changed', async () => {
    reads(
      list([
        entry(ID),
        entry(OTHER, {
          actor: null,
          action: 'role.create',
          target: { type: 'role', id: OTHER, email: null },
          change: { name: 'helpers' }
        }),
        entry('00000000-0000-4000-8000-000000000003', {
          actor: { id: ID, email: null },
          action: 'something.new',
          target: { type: 'signup', id: null, email: null }
        })
      ])
    )
    renderIn('en', await AuditPage({ params: page() }))

    expect(screen.getByText('user bob@example.com')).toBeInTheDocument()
    expect(screen.getByText('The server’s command')).toBeInTheDocument()
    expect(screen.getByText('{"name":"helpers"}')).toBeInTheDocument()
    expect(screen.getByText('something.new')).toBeInTheDocument()
    expect(screen.getByText('signup')).toBeInTheDocument()
    expect(screen.getByText(ID, { selector: 'td, td *' })).toBeInTheDocument()
  })

  it('narrows to an action, an admin and an object, and shows the next page of the same filter', async () => {
    const pages = [
      list([entry(ID, { action: 'bot.run' })], { at: '2026-12-19T10:00:00.000Z', id: ID }),
      list([entry(OTHER, { action: 'bot.pause' })])
    ]
    let asked = 0
    const requests = stubApi({
      // The first page of the filter, then the next one of the same filter
      'POST /api/admin/audit/search': () => json(asked++ === 0 ? pages[0] : pages[1])
    })
    renderIn('en', await AuditPage({ params: page() }))

    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'bot.run' } })
    fireEvent.change(screen.getByLabelText('Admin: email or id'), { target: { value: ' admin ' } })
    fireEvent.change(screen.getByLabelText('Id of the object'), { target: { value: OTHER } })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    await waitFor(() => {
      expect(screen.getByRole('cell', { name: 'Bot paused' })).toBeInTheDocument()
    })

    expect(requests.map((request) => request.body)).toEqual([
      { action: 'bot.run', admin: 'admin', target: OTHER },
      { action: 'bot.run', admin: 'admin', target: OTHER, after: { at: '2026-12-19T10:00:00.000Z', id: ID } }
    ])
  })

  it('says when nothing passes the filter', async () => {
    reads(list([]))
    renderIn('en', await AuditPage({ params: page() }))

    expect(screen.getByText('No entry matches the filter.')).toBeInTheDocument()
  })
})
