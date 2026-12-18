import { fireEvent, screen, waitFor } from '@testing-library/react'
import { UserMenu } from '../../src/components/shell/user-menu'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => mockRouter }))

const account = { email: 'ann@example.com', name: 'Ann Lee', avatarUrl: null }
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
