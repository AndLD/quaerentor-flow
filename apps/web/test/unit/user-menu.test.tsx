import { type OwnAccess, PERMISSION } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import CabinetLayout from '../../src/app/[locale]/app/layout'
import { AreaShell } from '../../src/components/shell/area-shell'
import { UserMenu } from '../../src/components/shell/user-menu'
import { AREA_PATH } from '../../src/lib/session/areas'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => mockRouter }))

const mockAccess = jest.fn<Promise<OwnAccess>, []>()
jest.mock('../../src/lib/admin/read-access', () => ({ readOwnAccess: () => mockAccess() }))
jest.mock('../../src/lib/session/read-session', () => ({
  readSession: () => Promise.resolve({ access: 'approved', eraseAt: null, tourDone: true, ...mockAccount })
}))
const mockAccount = { email: 'ann@example.com', name: 'Ann Lee', avatarUrl: null }

const account = { email: 'ann@example.com', name: 'Ann Lee', avatarUrl: null, timeZone: 'UTC' }
const trigger = (name = 'Account'): HTMLElement => screen.getByRole('button', { name })
const items = (): HTMLElement[] => screen.getAllByRole('menuitem')

/** Opens the menu as a keyboard does: Enter on the focused avatar. */
function open(name?: string): void {
  trigger(name).focus()
  fireEvent.keyDown(trigger(name), { key: 'Enter' })
}

beforeEach(() => jest.clearAllMocks())

describe('the person’s menu', () => {
  it('shows their initials without a picture, and their picture with one', () => {
    const { unmount } = renderIn('en', <UserMenu account={account} />)
    expect(trigger()).toHaveTextContent('AL')
    unmount()

    renderIn('en', <UserMenu account={{ ...account, avatarUrl: '/api/files/avatars/a.jpg' }} />)
    expect(trigger().querySelector('img')).toHaveAttribute('src', '/api/files/avatars/a.jpg')
  })

  it('opens with the keyboard, shows the email and the pages, moves by the arrows and closes by Escape', async () => {
    renderIn('en', <UserMenu account={account} />)
    expect(screen.queryByText('ann@example.com')).not.toBeInTheDocument()

    open()

    expect(screen.getByRole('menu')).toHaveTextContent('ann@example.com')
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveAttribute('href', '/en/app/settings')
    expect(screen.getByRole('menuitem', { name: 'Security' })).toHaveAttribute('href', '/en/app/settings/security')
    await waitFor(() => {
      expect(items()[0]).toHaveFocus()
    })
    fireEvent.keyDown(items()[0] as HTMLElement, { key: 'ArrowDown' })
    await waitFor(() => {
      expect(items()[1]).toHaveFocus()
    })
    fireEvent.keyDown(items()[1] as HTMLElement, { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(trigger()).toHaveFocus()
    })
  })

  it('signs out in the API before it goes to the sign-in page', async () => {
    const asked = stubApi({ 'DELETE /api/session': () => json({ signedOut: true }) })
    renderIn('en', <UserMenu account={account} />)
    open()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in')
    })
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/session', body: undefined }])
  })

  it('says beside the avatar that the session could not be ended', async () => {
    stubApi({})
    renderIn('uk', <UserMenu account={{ ...account, email: null }} />)
    open('Обліковий запис')

    fireEvent.click(screen.getByRole('menuitem', { name: 'Вийти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Немає зв’язку з сервісом.')
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })
})

describe('the menu’s way to the other area (I-97)', () => {
  const item = (name: string): HTMLElement | null => screen.queryByRole('menuitem', { name })
  const holding = (permissions: OwnAccess['permissions'], secondFactor = true): OwnAccess => ({
    roles: permissions.length === 0 ? [] : [{ id: '018f0000-0000-7000-8000-000000000001', name: 'Support' }],
    permissions,
    secondFactor
  })

  async function openCabinet(): Promise<void> {
    renderIn('en', await CabinetLayout({ children: <p>Page</p>, params: Promise.resolve({ locale: 'en' }) }))
    open()
  }

  it.each([
    ['en', 'Admin area', 'Cabinet', 'Account'],
    ['uk', 'Адмін-панель', 'Кабінет', 'Обліковий запис']
  ] as const)('leads to the area it is given, above the settings, in %s', (locale, admin, cabinet, account_) => {
    const { unmount } = renderIn(locale, <UserMenu account={account} otherArea={AREA_PATH.Admin} />)
    open(account_)
    expect(items()[0]).toHaveTextContent(admin)
    expect(items()[0]).toHaveAttribute('href', `/${locale}/admin`)
    expect(items()[0]?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    unmount()

    renderIn(locale, <UserMenu account={account} otherArea={AREA_PATH.Cabinet} />)
    open(account_)
    expect(items()[0]).toHaveTextContent(cabinet)
    expect(items()[0]).toHaveAttribute('href', `/${locale}/app`)
  })

  it.each([true, false])(
    'leads from the cabinet to the admin area a person with a role, code passed: %s',
    async (code) => {
      mockAccess.mockResolvedValue(holding([PERMISSION.UsersView], code))

      await openCabinet()

      expect(item('Admin area')).toHaveAttribute('href', '/en/admin')
      expect(item('Cabinet')).not.toBeInTheDocument()
    }
  )

  it('has no such item in the cabinet of a person with no role', async () => {
    mockAccess.mockResolvedValue(holding([]))

    await openCabinet()

    expect(item('Admin area')).not.toBeInTheDocument()
    expect(item('Settings')).toBeInTheDocument()
  })

  it('has no such item, and the cabinet still works, when the roles cannot be read', async () => {
    mockAccess.mockRejectedValue(new Error('The API answered 500 to the question of the access'))

    await openCabinet()

    expect(item('Admin area')).not.toBeInTheDocument()
    expect(screen.getByRole('main', { hidden: true })).toHaveTextContent('Page')
  })

  it('leads everyone in the admin area back to the cabinet', () => {
    renderIn(
      'en',
      <AreaShell area={AREA_PATH.Admin} account={account}>
        page
      </AreaShell>
    )

    open()

    expect(item('Cabinet')).toHaveAttribute('href', '/en/app')
    expect(item('Admin area')).not.toBeInTheDocument()
  })
})
