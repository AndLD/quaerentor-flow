import type { Account, OwnAccess, Permission } from '@quaerentor/contracts'
import { PERMISSION } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import AnalyticsPage from '../../src/app/[locale]/admin/analytics/page'
import { ADMIN_PAGES, isOpenTo } from '../../src/lib/admin/pages'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockAccess = jest.fn<Promise<OwnAccess>, []>()
let mockUmami: { scriptUrl: string; websiteId: string } | null = null

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/analytics/umami', () => ({
  ...jest.requireActual<typeof import('../../src/lib/analytics/umami')>('../../src/lib/analytics/umami'),
  readUmami: () => Promise.resolve(mockUmami)
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/analytics',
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
const page = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

beforeEach(() => {
  mockUmami = null
  mockSession.mockResolvedValue(ann)
  mockAccess.mockResolvedValue(access([PERMISSION.AnalyticsView]))
})

describe('the analytics page of the admin area (task 14.12)', () => {
  it('is in the sidebar of an admin who holds analytics.view, and of no other', () => {
    const analytics = ADMIN_PAGES.find((known) => known.path === '/analytics')

    expect(analytics).toBeDefined()
    expect(isOpenTo(analytics as (typeof ADMIN_PAGES)[number], [PERMISSION.AnalyticsView])).toBe(true)
    expect(isOpenTo(analytics as (typeof ADMIN_PAGES)[number], [PERMISSION.AuditView])).toBe(false)
  })

  it('does not exist without analytics.view', async () => {
    mockAccess.mockResolvedValue(access([PERMISSION.UsersView]))

    await expect(AnalyticsPage({ params: page('en') })).rejects.toThrow('NOT_FOUND')
  })

  it.each([
    ['en', 'Open the statistics in Umami', 'sign-up-submitted', 'A visitor sent the sign-up form.'],
    ['uk', 'Відкрити статистику в Umami', 'email-confirmed', 'Відвідувач підтвердив пошту кодом.']
  ] as const)(
    'links in %s to the site’s statistics in Umami and lists the funnel’s events',
    async (locale, link, event, text) => {
      mockUmami = { scriptUrl: 'https://analytics.example.test/script.js', websiteId: 'site-id' }

      renderIn(locale, await AnalyticsPage({ params: page(locale) }))

      const open = screen.getByRole('link', { name: link })
      expect(open).toHaveAttribute('href', 'https://analytics.example.test/websites/site-id')
      expect(open).toHaveAttribute('target', '_blank')
      expect(open).toHaveAttribute('rel', 'noopener noreferrer')
      expect(screen.getByText(event)).toBeInTheDocument()
      expect(screen.getByText(text)).toBeInTheDocument()
      expect(screen.getByText('signed-in')).toBeInTheDocument()
    }
  )

  it('says that Umami is not set up, with no link, while it is not', async () => {
    renderIn('en', await AnalyticsPage({ params: page('en') }))

    expect(screen.getByRole('status')).toHaveTextContent('Umami is not set up')
    expect(screen.queryByRole('link', { name: /Umami/ })).not.toBeInTheDocument()
  })
})
