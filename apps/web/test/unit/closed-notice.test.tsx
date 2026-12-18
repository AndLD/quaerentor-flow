import { fireEvent, screen, waitFor } from '@testing-library/react'
import { ClosedNotice } from '../../src/components/admin/closed-notice'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/admin', useRouter: () => mockRouter }))

const SETTINGS = 'Open the security settings'

describe('why the admin area is closed', () => {
  it.each([
    ['no password', { password: false, authenticator: false }, /signs in with Google alone/],
    ['no authenticator app', { password: true, authenticator: false }, /has no authenticator app/]
  ])('with %s, points to the security settings', (_, ways, reason) => {
    renderIn('en', <ClosedNotice ways={ways} />)

    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: SETTINGS })).toBeInTheDocument()
  })

  it('with both, says the session was opened without the code, names no Google, and signs in again', async () => {
    const asked = stubApi({ 'DELETE /api/session': () => json({ signedOut: true }) })
    renderIn('en', <ClosedNotice ways={{ password: true, authenticator: true }} />)

    expect(screen.getByText(/opened without the code/)).toBeInTheDocument()
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: SETTINGS })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out and sign in again' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in?next=%2Fadmin')
    })
    expect(asked).toEqual([{ method: 'DELETE', path: '/api/session', body: undefined }])
  })

  it('stays, and says so, when the session could not be ended', async () => {
    mockRouter.replace.mockClear()
    stubApi({})
    renderIn('en', <ClosedNotice ways={{ password: true, authenticator: true }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sign out and sign in again' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The service cannot be reached.')
    expect(screen.getByRole('button', { name: 'Sign out and sign in again' })).toBeEnabled()
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })
})
