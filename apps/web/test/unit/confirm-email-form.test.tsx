import { fireEvent, screen, waitFor } from '@testing-library/react'
import { ConfirmEmailForm } from '../../src/components/account/confirm-email-form'
import { consentCookie } from '../../src/lib/analytics/consent'
import { setMeasuring } from '../../src/lib/analytics/events'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/confirm-email', useRouter: () => mockRouter }))

/** The names of the events that the stub of Umami's script was asked to send. */
const sentNames = (track: jest.Mock): (string | undefined)[] =>
  track.mock.calls.map(
    ([payload]: [(own: { url: string; referrer: string }) => { name?: string }]) =>
      payload({ url: '/', referrer: '' }).name
  )

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

beforeEach(() => {
  window.sessionStorage.clear()
  window.sessionStorage.setItem('account-email', 'ann@example.com')
})

describe('the confirmation of an email', () => {
  it('asks for the code as a one-time numeric code, with the email the person gave, which they can change', () => {
    renderIn('en', <ConfirmEmailForm />)

    expect(screen.getByRole('heading', { level: 1, name: 'Confirm your email' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('ann@example.com')
    const code = screen.getByLabelText('Code from the email')
    expect(code).toHaveAttribute('autocomplete', 'one-time-code')
    expect(code).toHaveAttribute('inputmode', 'numeric')
    expect(code).toHaveAccessibleDescription('Six digits')

    fill('Email', 'other@example.com')
    expect(window.sessionStorage.getItem('account-email')).toBe('other@example.com')
  })

  it('sends the code, and goes to the sign-in page with the word that it is confirmed and no data in the address', async () => {
    const asked = stubApi({ 'POST /api/sign-up/confirm': () => json({ confirmed: true }) })
    renderIn('uk', <ConfirmEmailForm />)
    fill('Код із листа', ' 123456 ')

    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити' }))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/uk/sign-in?notice=confirmed')
    })
    expect(asked).toEqual([
      { method: 'POST', path: '/api/sign-up/confirm', body: { email: 'ann@example.com', code: '123456' } }
    ])
  })

  it('names the code when it is not six digits, and says when the code is wrong', async () => {
    const asked = stubApi({ 'POST /api/sign-up/confirm': () => refusal('code_refused') })
    renderIn('en', <ConfirmEmailForm />)
    fill('Code from the email', '12ab')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(screen.getByLabelText('Code from the email')).toHaveAccessibleDescription('The code is six digits')
    expect(asked).toHaveLength(0)

    fill('Code from the email', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong or has expired.')
  })

  it('sends a new code on request, and says so', async () => {
    const asked = stubApi({ 'POST /api/sign-up/resend': () => json({ sent: true }) })
    renderIn('en', <ConfirmEmailForm />)

    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }))

    expect(await screen.findByRole('status')).toHaveTextContent('A new code is on its way.')
    expect(asked).toEqual([{ method: 'POST', path: '/api/sign-up/resend', body: { email: 'ann@example.com' } }])
  })

  it('names the email when a new code is asked for with none, and tells a refusal of the new code', async () => {
    window.sessionStorage.setItem('account-email', 'not an email')
    stubApi({ 'POST /api/sign-up/resend': () => refusal('too_many_attempts', 429) })
    renderIn('en', <ConfirmEmailForm />)

    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address')

    fill('Email', 'ann@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts.')
  })

  it('sends the funnel’s event once the email is confirmed, the visitor having allowed analytics (task 14.12)', async () => {
    const track = jest.fn()
    window.umami = { track }
    document.cookie = consentCookie({ analytics: true }, false)
    setMeasuring(true)
    stubApi({ 'POST /api/sign-up/confirm': () => json({ confirmed: true }) })
    renderIn('en', <ConfirmEmailForm />)
    fill('Code from the email', '123456')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => {
      expect(sentNames(track)).toEqual(['email-confirmed'])
    })
    setMeasuring(false)
    delete window.umami
    document.cookie = 'consent=; Max-Age=0; Path=/'
  })
})
