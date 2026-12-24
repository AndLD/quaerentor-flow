import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { SignUpForm } from '../../src/components/account/sign-up-form'
import { consentCookie } from '../../src/lib/analytics/consent'
import { setMeasuring } from '../../src/lib/analytics/events'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/sign-up', useRouter: () => mockRouter }))

/** The names of the events that the stub of Umami's script was asked to send. */
const sentNames = (track: jest.Mock): (string | undefined)[] =>
  track.mock.calls.map(
    ([payload]: [(own: { url: string; referrer: string }) => { name?: string }]) =>
      payload({ url: '/', referrer: '' }).name
  )

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

/** The button that sends the form: the field of the password has a button of its own, to show what was typed. */
const submitButton = (): HTMLElement => screen.getByRole('button', { name: /^(?!Show$|Hide$|Показати$|Сховати$)/ })

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('the sign-up form', () => {
  it('asks for the email, a new password and the terms, and tells the browser which is which', () => {
    renderIn('en', <SignUpForm />)

    expect(screen.getByRole('heading', { level: 1, name: 'Create an account' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('autocomplete', 'new-password')
    expect(password).toHaveAccessibleDescription('At least 10 characters, with no space at the start or the end')
    expect(screen.getByRole('checkbox', { name: 'I accept the terms of use and the privacy policy' })).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/sign-in')
  })

  it('names what is wrong before it sends anything: no email, a short password, the terms not accepted', () => {
    const asked = stubApi({})
    renderIn('en', <SignUpForm />)
    fill('Password', 'short')

    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter a valid email address')
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Use at least 10 characters, with no space at the start or the end'
    )
    const terms = screen.getByRole('checkbox')
    expect(terms).toHaveAccessibleDescription('Accept the terms and the policy to continue')
    expect(asked).toHaveLength(0)
  })

  it.each([
    ['en', 'Email', 'Password', 'I accept the terms of use and the privacy policy', 'en'],
    ['uk', 'Електронна пошта', 'Пароль', 'Я приймаю умови користування та політику конфіденційності', 'uk']
  ] as const)(
    'makes the account in the language of the page (%s), and goes to the code',
    async (language, email, password, terms, sent) => {
      const asked = stubApi({ 'POST /api/sign-up': () => json({ sent: true }) })
      renderIn(language, <SignUpForm />)
      fill(email, 'ann@example.com')
      fill(password, 'a long enough password')
      fireEvent.click(screen.getByRole('checkbox', { name: terms }))

      fireEvent.click(submitButton())

      await waitFor(() => {
        expect(mockRouter.push).toHaveBeenCalledWith(`/${language}/confirm-email`)
      })
      expect(asked).toEqual([
        {
          method: 'POST',
          path: '/api/sign-up',
          body: { email: 'ann@example.com', password: 'a long enough password', language: sent, acceptsTerms: true }
        }
      ])
      expect(window.sessionStorage.getItem('account-email')).toBe('ann@example.com')
    }
  )

  it.each([
    ['email_taken', 409, 'An account with this email exists already. Sign in or reset the password.'],
    ['password_refused', 422, 'This password is not accepted. Choose another one.'],
    ['too_many_attempts', 429, 'Too many attempts. Try again a little later.']
  ] as const)('tells a refusal by its code (%s)', async (code, status, text) => {
    stubApi({ 'POST /api/sign-up': () => refusal(code, status) })
    renderIn('en', <SignUpForm />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a long enough password')
    fireEvent.click(screen.getByRole('checkbox'))

    fireEvent.click(submitButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(mockRouter.push).not.toHaveBeenCalled()
    // Only a taken email is helped on its way to the code of its first sign-up (I-183)
    expect(screen.queryByRole('link', { name: 'Confirm the email' }) !== null).toBe(code === 'email_taken')
  })

  it('shows what was typed in the field of the password on request, and hides it again', () => {
    renderIn('en', <SignUpForm />)
    fill('Password', 'a long enough password')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(password).toHaveValue('a long enough password')

    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('takes the acceptance back when the box is cleared', () => {
    const asked = stubApi({})
    renderIn('en', <SignUpForm />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a long enough password')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('checkbox'))

    fireEvent.click(submitButton())

    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true')
    expect(asked).toHaveLength(0)
  })

  it('sends the funnel’s event once the account is made, only while measuring is allowed (task 14.12)', async () => {
    const track = jest.fn()
    window.umami = { track }
    document.cookie = consentCookie({ analytics: true }, false)
    stubApi({ 'POST /api/sign-up': () => json({ sent: true }) })
    const submit = async (): Promise<void> => {
      mockRouter.push.mockClear()
      renderIn('en', <SignUpForm />)
      fill('Email', 'ann@example.com')
      fill('Password', 'a long enough password')
      fireEvent.click(screen.getByRole('checkbox'))
      fireEvent.click(submitButton())
      await waitFor(() => {
        expect(mockRouter.push).toHaveBeenCalled()
      })
      cleanup()
    }

    await submit()
    expect(track).not.toHaveBeenCalled()

    setMeasuring(true)
    await submit()
    expect(track).toHaveBeenCalledTimes(1)
    expect(sentNames(track)).toEqual(['sign-up-submitted'])
    setMeasuring(false)
    delete window.umami
    document.cookie = 'consent=; Max-Age=0; Path=/'
  })
})
