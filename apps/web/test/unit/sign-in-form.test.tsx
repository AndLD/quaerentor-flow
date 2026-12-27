import { fireEvent, screen, waitFor } from '@testing-library/react'
import { SignInForm } from '../../src/components/account/sign-in-form'
import { consentCookie } from '../../src/lib/analytics/consent'
import { setMeasuring } from '../../src/lib/analytics/events'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'
import { messages } from '../../src/i18n/messages'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/sign-in', useRouter: () => mockRouter }))

const account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'en',
  timeZone: 'Europe/Kyiv',
  createdAt: '2026-12-12T10:00:00.000Z'
}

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
})

describe('the sign-in form', () => {
  it('asks for the email and the password, and tells the browser which is which', () => {
    renderIn('en', <SignInForm next={null} notice={null} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'email')
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/en/reset-password')
    expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/en/sign-up')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sends nothing, and names the fields, while the email or the password is not given', () => {
    const asked = stubApi({})
    renderIn('en', <SignInForm next={null} notice={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    const email = screen.getByLabelText('Email')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter a valid email address')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password')
    expect(asked).toHaveLength(0)
  })

  it('asks for the code of the authenticator app after the password, and goes on with it', async () => {
    let tries = 0
    const asked = stubApi({
      'POST /api/session': () => refusal('second_factor_needed', 403),
      'POST /api/session/second-factor': () => (++tries === 1 ? refusal('code_refused') : json(account))
    })
    renderIn('en', <SignInForm next="/app/bots" notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Enter the code' })).toBeInTheDocument()
    const code = screen.getByLabelText('Code from the app')
    expect(code).toHaveAttribute('autocomplete', 'one-time-code')
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    fill('Code from the app', '12')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(code).toHaveAccessibleDescription('The code is six digits')
    fill('Code from the app', '000000')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong')
    fill('Code from the app', '123456')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/app/bots')
    })
    expect(asked.at(-1)).toEqual({ method: 'POST', path: '/api/session/second-factor', body: { code: '123456' } })
  })

  it('goes back to the password when the wait for the code is over, and when the person wants to', async () => {
    stubApi({
      'POST /api/session': () => refusal('second_factor_needed', 403),
      'POST /api/session/second-factor': () => refusal('sign_in_expired', 401)
    })
    renderIn('en', <SignInForm next={null} notice={null} />)
    const toTheCode = async (): Promise<void> => {
      fill('Email', 'ann@example.com')
      fill('Password', 'a password')
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
      await screen.findByLabelText('Code from the app')
    }
    await toTheCode()
    fill('Code from the app', '123456')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The sign-in waited too long')
    await toTheCode()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the password' }))
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['en', null, '/app'],
    ['en', '/admin', '/admin'],
    ['uk', null, '/app'],
    ['uk', '/app/bots', '/app/bots'],
    ['de', null, '/app']
  ] as const)(
    'goes on in the language of the page, whatever the language of the account (page in %s, next %s)',
    async (page, next, path) => {
      const asked = stubApi({ 'POST /api/session': () => json(account) })
      renderIn(page, <SignInForm next={next} notice={null} />)
      fill(messages[page].Fields.email.label, 'ann@example.com')
      fill(messages[page].Fields.password.label, 'a password')

      fireEvent.click(screen.getByRole('button'))

      await waitFor(() => {
        expect(mockRouter.replace).toHaveBeenCalledWith(`/${page}${path}`)
      })
      expect(asked).toEqual([
        { method: 'POST', path: '/api/session', body: { email: 'ann@example.com', password: 'a password' } }
      ])
    }
  )

  it('goes on in the language of the page after the code of the authenticator app too, whatever the language of the account', async () => {
    stubApi({
      'POST /api/session': () => refusal('second_factor_needed', 403),
      'POST /api/session/second-factor': () => json(account)
    })
    renderIn('uk', <SignInForm next="/app/bots" notice={null} />)
    fill(messages.uk.Fields.email.label, 'ann@example.com')
    fill(messages.uk.Fields.password.label, 'a password')
    fireEvent.click(screen.getByRole('button'))
    await screen.findByLabelText(messages.uk.Fields.authenticatorCode.label)
    fill(messages.uk.Fields.authenticatorCode.label, '123456')
    fireEvent.click(screen.getByRole('button', { name: messages.uk.SignIn.submit }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/uk/app/bots')
    })
  })

  it('stays in the language of the page when the account has a language the site does not speak', async () => {
    stubApi({ 'POST /api/session': () => json({ ...account, language: 'ja' }) })
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/app')
    })
  })

  it('keeps the button off and named while the answer is awaited', async () => {
    let answer: (response: Response) => void = () => undefined
    stubApi({
      'POST /api/session': () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        })
    })
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('button', { name: 'Signing in…' })).toBeDisabled()
    answer(refusal('sign_in_refused', 401))
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it.each([
    ['en', 'sign_in_refused', 'The email or the password is wrong.'],
    ['uk', 'sign_in_refused', 'Неправильна пошта або пароль.'],
    ['en', 'too_many_attempts', 'Too many attempts. Try again a little later.'],
    ['en', 'identity_unavailable', 'Signing in is not available now. Try again a little later.'],
    ['en', 'internal', 'Something went wrong. Try again.']
  ] as const)('tells a refusal by its code in %s: %s', async (language, code, text) => {
    stubApi({ 'POST /api/session': () => refusal(code, 401) })
    renderIn(language, <SignInForm next={null} notice={null} />)
    fill(language === 'en' ? 'Email' : 'Електронна пошта', 'ann@example.com')
    fill(language === 'en' ? 'Password' : 'Пароль', 'wrong')

    fireEvent.click(screen.getByRole('button'))

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(mockRouter.replace).not.toHaveBeenCalled()
  })

  it('tells that the service cannot be reached', async () => {
    stubApi({})
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button'))

    expect(await screen.findByRole('alert')).toHaveTextContent('The service cannot be reached.')
  })

  it('tells an answer that is not the API’s as a failure of the service', async () => {
    stubApi({ 'POST /api/session': () => new Response('<html>', { status: 502 }) })
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.')
  })

  it('sends a person whose email is not confirmed to confirm it, with a new code on its way', async () => {
    const asked = stubApi({
      'POST /api/session': () => refusal('email_not_confirmed', 403),
      'POST /api/sign-up/resend': () => json({ sent: true })
    })
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'new@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button'))

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith('/en/confirm-email')
    })
    expect(asked.map(({ path }) => path)).toEqual(['/api/session', '/api/sign-up/resend'])
    expect(asked[1]?.body).toEqual({ email: 'new@example.com' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['confirmed', 'Your email is confirmed. Sign in; if the password does not work, reset it.'],
    ['password-changed', 'Your password is changed. Sign in with the new one.'],
    ['deletion-scheduled', 'Your account will be deleted in 30 days. Sign in before then to keep it.']
  ] as const)('tells a person who comes from another page what was done (%s)', (notice, text) => {
    renderIn('en', <SignInForm next={null} notice={notice} />)

    expect(screen.getByRole('status')).toHaveTextContent(text)
  })

  it('takes the email that the person typed on another page', () => {
    window.sessionStorage.setItem('account-email', 'ann@example.com')

    renderIn('en', <SignInForm next={null} notice={null} />)

    expect(screen.getByLabelText('Email')).toHaveValue('ann@example.com')
  })

  it('sends the funnel’s event once the person is in, the visitor having allowed analytics (task 14.12)', async () => {
    const track = jest.fn()
    window.umami = { track }
    document.cookie = consentCookie({ analytics: true }, false)
    setMeasuring(true)
    stubApi({ 'POST /api/session': () => json(account) })
    renderIn('en', <SignInForm next={null} notice={null} />)
    fill('Email', 'ann@example.com')
    fill('Password', 'a password')

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => {
      expect(sentNames(track)).toEqual(['signed-in'])
    })
    setMeasuring(false)
    delete window.umami
    document.cookie = 'consent=; Max-Age=0; Path=/'
  })
})
