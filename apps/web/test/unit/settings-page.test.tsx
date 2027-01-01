import type { Account } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import CabinetLayout from '../../src/app/[locale]/app/layout'
import SettingsPage from '../../src/app/[locale]/app/settings/page'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()

const mockHasPassword = jest.fn<Promise<boolean>, []>()

jest.mock('../../src/lib/security/read-security', () => ({ hasPassword: () => mockHasPassword() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/settings',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ann: Account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: 'Ann',
  avatarUrl: '/api/files/avatars/22222222-2222-4222-8222-222222222222.jpg',
  language: 'uk',
  timeZone: 'Europe/Kiev',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}

const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

beforeEach(() => {
  mockSession.mockResolvedValue(ann)
  mockHasPassword.mockResolvedValue(true)
})

describe('the settings page', () => {
  it.each([
    [
      'en',
      'Settings',
      ['Profile', 'Language and time zone', 'Plan and payments', 'Notifications', 'Setup and tour', 'Your data']
    ],
    [
      'uk',
      'Налаштування',
      ['Профіль', 'Мова й часовий пояс', 'План і платежі', 'Сповіщення', 'Налаштування бота і тур', 'Ваші дані']
    ]
  ] as const)('shows the account’s six cards in %s', async (locale, title, cards) => {
    renderIn(locale, await SettingsPage({ params: params(locale) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getAllByRole('region').map((card) => within(card).getByRole('heading').textContent)).toEqual(cards)
    expect(screen.getByRole('img')).toHaveAttribute('src', ann.avatarUrl)
    expect(screen.getByLabelText(locale === 'en' ? 'Name' : 'Ім’я')).toHaveValue('Ann')
    // The user's own time zone is chosen, by the name the service uses, and the list has no old name
    const zone = screen.getByLabelText<HTMLSelectElement>(locale === 'en' ? 'Time zone' : 'Часовий пояс')
    expect(zone).toHaveValue('Europe/Kyiv')
    expect([...zone.options].map((option) => option.value)).not.toContain('Europe/Kiev')
  })

  it.each([true, false])(
    'has no form of the email or the password, with a password: %s, and leads to the security page',
    async (password) => {
      mockHasPassword.mockResolvedValue(password)
      renderIn('en', await SettingsPage({ params: params('en') }))

      for (const name of ['Email', 'Password', 'Email and password']) {
        expect(screen.queryByRole('region', { name })).not.toBeInTheDocument()
      }
      const profile = screen.getByRole('region', { name: 'Profile' })
      expect(within(profile).getByRole('link', { name: 'Change the email or the password' })).toHaveAttribute(
        'href',
        '/en/app/settings/security'
      )
    }
  )

  it('sends a visitor with no session to the sign-in page, which brings them back', async () => {
    mockSession.mockResolvedValue(null)

    await expect(SettingsPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/sign-in?next=%2Fapp')
  })
})

describe('the sidebar of each area', () => {
  it('has the bots after the overview in the cabinet, and the settings are in the person’s menu', async () => {
    renderIn('en', await CabinetLayout({ children: 'inside', params: params('en') }))
    expect(
      within(screen.getAllByRole('navigation')[0] as HTMLElement)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Overview', '/en/app'],
      ['Bots', '/en/app/bots']
    ])
  })
})
