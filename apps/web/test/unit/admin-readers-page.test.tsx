import type { Account, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import ReadersPage from '../../src/app/[locale]/admin/readers/page'
import { stubApi } from './api-stub'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
const mockGet = jest.fn<Promise<unknown>, [string]>()
const mockPost = jest.fn<Promise<unknown>, [string, unknown]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () =>
    Promise.resolve({
      GET: (path: string) => mockGet(path),
      POST: (path: string, init: unknown) => mockPost(path, init)
    })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/readers',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = { id: 'a', email: 'admin@example.com', access: 'active', eraseAt: null, timeZone: 'Europe/Kyiv' } as Account
const ACCOUNT = '00000000-0000-4000-8000-0000000000a1'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: '00000000-0000-4000-8000-000000000001', name: 'keepers' }],
  permissions: [...permissions],
  secondFactor: true
})
const reader = {
  telegramId: '7000000001',
  nickname: 'pat',
  name: 'Pat Reader',
  language: 'uk',
  languageOfAccount: false,
  state: 'active',
  wantsBack: false,
  stoppedWhileRemoved: false,
  since: '2026-12-20T10:00:00.000Z',
  stateAt: null,
  bots: [],
  account: null
}

beforeEach(() => {
  stubApi({})
  mockSession.mockResolvedValue(ann)
  mockGet.mockImplementation((path) => {
    const answers: Record<string, unknown> = {
      '/admin/readers/links': { links: [] },
      '/admin/readers/settings': { cleanup: { enabled: true, days: 14 } },
      '/admin/readers/bots': {
        bots: [{ id: '00000000-0000-4000-8000-0000000000b1', name: 'Mine', language: 'uk' }],
        language: 'uk'
      }
    }
    return Promise.resolve({ data: answers[path], response: { status: 200 } })
  })
  mockPost.mockResolvedValue({ data: { readers: [reader], next: null }, response: { status: 200 } })
})

describe('the page of the readers', () => {
  it('shows an admin who may change everything: the form, the clean-up as it stands, the readers', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersView, PERMISSION.ReadersManage]))
    renderIn('en', await ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) }))
    expect(screen.getByRole('heading', { level: 1, name: 'Readers' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make the link' })).toBeInTheDocument()
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is on: 14 days.')
    expect(screen.getByText('Pat Reader')).toBeInTheDocument()
    expect(mockPost).toHaveBeenCalledWith('/admin/readers/search', { body: {} })
    // The language of the form begins as the admin's own pages' language
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('uk')
  })

  it("asks for one account's reader when the page of that user sent the admin here", async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersView]))
    renderIn(
      'en',
      await ReadersPage({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({ account: ACCOUNT })
      })
    )
    expect(mockPost).toHaveBeenCalledWith('/admin/readers/search', { body: { accountId: ACCOUNT } })
    expect(screen.getByText('Only the reader of one account is shown.')).toBeInTheDocument()
    // A viewer has no form, no bots and no change; and what is not an id of an account is not asked for
    expect(screen.queryByRole('button', { name: 'Make the link' })).not.toBeInTheDocument()
  })

  it('ignores a filter that is no account, and reads for readers.manage alone, as the page of a bot does', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersManage]))
    renderIn(
      'en',
      await ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({ account: 'x' }) })
    )
    expect(mockPost).toHaveBeenCalledWith('/admin/readers/search', { body: {} })
    expect(screen.getByRole('button', { name: 'Make the link' })).toBeInTheDocument()
  })

  it('links the bots of the readers for an admin who holds bots.view, and names them for another', async () => {
    const withBots = {
      data: { readers: [{ ...reader, bots: [{ id: BOT, name: 'Mine', language: 'uk' }] }], next: null },
      response: { status: 200 }
    }
    mockPost.mockResolvedValue(withBots)
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersView, PERMISSION.BotsView]))
    const { unmount } = renderIn(
      'en',
      await ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) })
    )
    expect(screen.getByRole('link', { name: 'Mine' })).toHaveAttribute('href', `/en/admin/bots/${BOT}`)
    unmount()
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersView]))
    renderIn('en', await ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Mine')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Mine' })).toBeNull()
  })

  it('does not exist without a permission of the readers, and leaves the clean-up off where it cannot be read', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))
    await expect(
      ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) })
    ).rejects.toThrow('NOT_FOUND')
    mockAccess.mockResolvedValue(access([PERMISSION.ReadersView]))
    mockGet.mockImplementation((path) =>
      path === '/admin/readers/settings'
        ? Promise.reject(new Error('refused'))
        : Promise.resolve({ data: { links: [] }, response: { status: 200 } })
    )
    renderIn('en', await ReadersPage({ params: Promise.resolve({ locale: 'en' }), searchParams: Promise.resolve({}) }))
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is off')
  })
})
