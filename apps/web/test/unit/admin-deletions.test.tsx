import type { Account, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import DeletionsPage from '../../src/app/[locale]/admin/deletions/page'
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
  usePathname: () => '/en/admin/deletions',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: 'Europe/Kyiv' } as Account
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: '00000000-0000-4000-8000-000000000001', name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockGet.mockResolvedValue({
    data: {
      deletions: [
        {
          userId: '00000000-0000-4000-8000-0000000000a1',
          email: null,
          name: 'Bob',
          requestedAt: '2026-12-01T23:30:00.000Z',
          eraseAt: '2026-12-31T23:30:00.000Z',
          admin: false
        }
      ]
    },
    response: { status: 200 }
  })
})

describe('the page of the pending deletions', () => {
  it('lists them for users.deletion, the times in the admin’s zone', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersDeletion]))
    renderIn('en', await DeletionsPage({ params: page() }))

    expect(screen.getByRole('heading', { level: 1, name: 'Deletions' })).toBeInTheDocument()
    expect(screen.getByText('Bob')).toBeInTheDocument()
    expect(screen.getByText(/Erased .*Jan 1, 2027/)).toBeInTheDocument()
    expect(mockGet).toHaveBeenCalledWith('/admin/deletions')
  })

  it('does not exist without users.deletion', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))

    await expect(DeletionsPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })
})
