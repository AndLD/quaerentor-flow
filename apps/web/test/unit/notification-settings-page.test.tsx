import type { Account, NotificationSettings } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import NotificationSettingsPage from '../../src/app/[locale]/app/settings/notifications/page'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockGet = jest.fn<Promise<{ data?: NotificationSettings | { bots: [] }; response: Response }>, [string]>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/settings/notifications',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ann = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: 'Ann',
  avatarUrl: null,
  language: 'en',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
} as Account

const settings: NotificationSettings = {
  emailsSent: true,
  groups: [
    {
      group: 'bots_and_runs',
      locked: false,
      app: true,
      email: true,
      telegram: null,
      events: [{ kind: 'run.failed', locked: false, app: true, email: true, emailOff: false, telegram: null }]
    }
  ]
}

const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockGet.mockImplementation((path: string) =>
    Promise.resolve({
      // The bots shared with the user as an editor (task 22.5): the page reads them beside the settings
      data: path === '/notifications/shared-bots' ? { bots: [] } : settings,
      response: new Response()
    })
  )
})

describe('the page of the notification settings', () => {
  it.each([
    ['en', 'Notification settings', 'Back to settings', 'Bots and runs'],
    ['uk', 'Налаштування сповіщень', 'Назад до налаштувань', 'Боти й запуски']
  ] as const)('shows what the API says, with the way back, in %s', async (locale, title, back, group) => {
    renderIn(locale, await NotificationSettingsPage({ params: params(locale) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}/app/settings`)
    expect(screen.getByRole('heading', { level: 2, name: group })).toBeInTheDocument()
    expect(mockGet).toHaveBeenCalledWith('/notifications/settings')
    expect(mockGet).toHaveBeenCalledWith('/notifications/shared-bots')
  })

  it('sends a visitor with no session to the sign-in page, which brings them back', async () => {
    mockSession.mockResolvedValue(null)

    await expect(NotificationSettingsPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/sign-in?next=%2Fapp')
  })
})
