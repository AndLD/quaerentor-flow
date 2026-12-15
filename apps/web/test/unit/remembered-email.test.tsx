import { act, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import type { JSX } from 'react'
import { rememberEmail, useRememberedEmail } from '../../src/lib/remembered-email'

function Probe(): JSX.Element {
  const [email] = useRememberedEmail()
  return <p>{`email: ${email}`}</p>
}

afterEach(() => {
  jest.restoreAllMocks()
  window.sessionStorage.clear()
})

describe('the email kept for the tab', () => {
  it('is read from the session storage and follows a change at once', () => {
    window.sessionStorage.setItem('account-email', 'ann@example.com')
    render(<Probe />)
    expect(screen.getByText('email: ann@example.com')).toBeInTheDocument()

    act(() => {
      rememberEmail('bob@example.com')
    })

    expect(screen.getByText('email: bob@example.com')).toBeInTheDocument()
    expect(window.sessionStorage.getItem('account-email')).toBe('bob@example.com')
  })

  it('is empty on the server, which has no storage to read', () => {
    window.sessionStorage.setItem('account-email', 'ann@example.com')

    expect(renderToString(<Probe />)).toContain('email: ')
    expect(renderToString(<Probe />)).not.toContain('ann@example.com')
  })

  it('is empty, and no error, where the browser refuses the storage', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError')
    })
    render(<Probe />)

    act(() => {
      rememberEmail('ann@example.com')
    })

    expect(screen.getByText('email:')).toBeInTheDocument()
  })
})
