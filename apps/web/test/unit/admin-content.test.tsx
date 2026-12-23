import type { Account, ContentState, OwnAccess, Permission } from '@quaerentor/contracts'
import { CONTENT_KEY, PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import ContentPage from '../../src/app/[locale]/admin/content/page'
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
  usePathname: () => '/en/admin/content',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ann = {
  id: 'a',
  email: 'admin@example.com',
  access: 'active',
  eraseAt: null,
  timeZone: 'Europe/Kyiv'
} as Account
const ADMIN = '00000000-0000-4000-8000-000000000001'
const access = (permissions: readonly Permission[]): OwnAccess => ({
  roles: [{ id: ADMIN, name: 'editors' }],
  permissions: [...permissions],
  secondFactor: true
})
const hidden: ContentState = { key: CONTENT_KEY.SocialProject, visible: false, changedAt: null, changedBy: null }
const shown: ContentState = {
  key: CONTENT_KEY.SocialProject,
  visible: true,
  // 23:30 UTC is the next day in Kyiv (I-132)
  changedAt: '2026-12-22T23:30:00.000Z',
  changedBy: { id: ADMIN, email: 'editor@example.com' }
}
const page = (): Promise<{ locale: string }> => Promise.resolve({ locale: 'en' })
const reads = (state: ContentState): void => {
  mockGet.mockResolvedValue({ data: { entries: [state] }, response: { status: 200 } })
}

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  reads(hidden)
})

describe('the page of the public content in the admin area (task 14.14)', () => {
  it('is in the sidebar for either permission and for no other', () => {
    const content = adminPageAt('/content')
    expect(ADMIN_PAGES).toContain(content)
    expect(isOpenTo(content, [PERMISSION.ContentVisibility])).toBe(true)
    expect(isOpenTo(content, [PERMISSION.ContentPreview])).toBe(true)
    expect(isOpenTo(content, [PERMISSION.ContentManage, PERMISSION.UsersView])).toBe(false)
  })

  it('does not exist without either permission', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentManage]))
    await expect(ContentPage({ params: page() })).rejects.toThrow('NOT_FOUND')
  })

  it('lists an entry never switched as hidden, with its name, where it is and a link to look at it', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility, PERMISSION.ContentPreview]))
    renderIn('en', await ContentPage({ params: page() }))

    const card = screen.getByRole('region', { name: 'The social project’s page' })
    expect(within(card).getByText('/en/social-project')).toBeInTheDocument()
    expect(within(card).getByTestId('content-state')).toHaveTextContent('Hidden from visitors')
    expect(within(card).getByText('Never switched: hidden by default')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Look at it' })).toHaveAttribute('href', '/en/social-project')
    expect(within(card).getByRole('button', { name: 'Make visible' })).toBeInTheDocument()
  })

  it('says who switched an entry last and when, in the admin’s zone, and offers to hide it', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    reads(shown)
    renderIn('en', await ContentPage({ params: page() }))

    expect(screen.getByTestId('content-state')).toHaveTextContent('Visible to everyone')
    expect(screen.getByText(/editor@example\.com, Dec 23, 2026/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make visible' })).not.toBeInTheDocument()
  })

  it('gives an admin who may only preview no switch, and the link only to look at it', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentPreview]))
    renderIn('en', await ContentPage({ params: page() }))

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Look at it' })).toBeInTheDocument()
  })

  it('gives an admin who may only switch no link to content that is hidden, since it would not open for them', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    renderIn('en', await ContentPage({ params: page() }))

    expect(screen.queryByRole('link', { name: 'Look at it' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make visible' })).toBeInTheDocument()
  })

  it('asks before it makes an entry visible, sends nothing when the admin declines, and shows it as visible once confirmed', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility, PERMISSION.ContentPreview]))
    const asked = stubApi({ 'PUT /api/admin/content/social-project': () => json(shown) })
    renderIn('en', await ContentPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Make visible' }))
    const window = screen.getByRole('dialog', { name: 'Make “The social project’s page” visible?' })
    fireEvent.click(within(window).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(asked).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Make visible' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Make it visible' }))
    await screen.findByRole('button', { name: 'Hide' })
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/content/social-project', body: { visible: true } }])
    expect(screen.getByTestId('content-state')).toHaveTextContent('Visible to everyone')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('hides an entry at once with no question, and tells a refusal', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    reads(shown)
    const asked = stubApi({
      'PUT /api/admin/content/social-project': () => json({ code: 'permission_missing', message: 'No' }, 403)
    })
    renderIn('en', await ContentPage({ params: page() }))

    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    await screen.findByRole('alert')
    expect(asked).toEqual([{ method: 'PUT', path: '/api/admin/content/social-project', body: { visible: false } }])
    expect(screen.getByTestId('content-state')).toHaveTextContent('Visible to everyone')
  })

  it('reads in Ukrainian', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    renderIn('uk', await ContentPage({ params: Promise.resolve({ locale: 'uk' }) }))

    expect(screen.getByRole('region', { name: 'Сторінка соціального проєкту' })).toBeInTheDocument()
    expect(screen.getByTestId('content-state')).toHaveTextContent('Приховано від відвідувачів')
  })

  it('says when an entry was switched, and not by whom, to an admin who may only preview', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentPreview]))
    reads({ ...shown, changedBy: null })
    renderIn('en', await ContentPage({ params: page() }))

    expect(screen.getByText('Dec 23, 2026, 1:30 AM GMT+2')).toBeInTheDocument()
    expect(screen.queryByText(/editor@example\.com/)).not.toBeInTheDocument()
  })

  it('names an admin whose account is gone as no one, and shows nothing for an entry the catalog does not know', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    mockGet.mockResolvedValue({
      data: {
        entries: [
          { ...shown, changedBy: { id: ADMIN, email: null } },
          { key: 'gone-page', visible: true, changedAt: null, changedBy: null }
        ]
      },
      response: { status: 200 }
    })
    renderIn('en', await ContentPage({ params: page() }))

    expect(screen.getByText(/an admin whose account is gone, Dec 23, 2026/)).toBeInTheDocument()
    expect(screen.getAllByTestId('content-state')).toHaveLength(1)
  })

  it('falls back to the first language for a language it does not know, and tells a refusal inside the question', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.ContentVisibility]))
    const asked = stubApi({
      'PUT /api/admin/content/social-project': () => json({ code: 'permission_missing', message: 'No' }, 403)
    })
    renderIn('en', await ContentPage({ params: Promise.resolve({ locale: 'xx' }) }))
    expect(screen.getByRole('region', { name: 'Сторінка соціального проєкту' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Make visible' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Make it visible' }))
    await within(screen.getByRole('dialog')).findByRole('alert')
    expect(asked).toHaveLength(1)
  })
})
