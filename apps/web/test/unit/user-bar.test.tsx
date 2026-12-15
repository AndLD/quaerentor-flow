import { fireEvent, screen, waitFor } from '@testing-library/react'
import { UserBar } from '../../src/components/shell/user-bar'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => mockRouter }))

describe('the email and the way out', () => {
  it('shows who is signed in, and signs out in the API before it goes to the sign-in page', async () => {
    const asked = stubApi({ 'DELETE /api/session': () => json({ signedOut: true }) })
    renderIn('en', <UserBar email="ann@example.com" />)
    expect(screen.getByText('ann@example.com')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in')
    })
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/session', body: undefined }])
  })

  it('stays, and says so, when the session could not be ended', async () => {
    stubApi({})
    renderIn('uk', <UserBar email={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Вийти' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Немає зв’язку з сервісом.')
    expect(screen.getByRole('button', { name: 'Вийти' })).toBeEnabled()
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })
})
