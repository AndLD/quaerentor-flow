import type { Account, AccountSecurity, ActiveSession } from '@quaerentor/contracts'
import { type BoundFunctions, fireEvent, type queries, screen, waitFor, within } from '@testing-library/react'
import SecurityPage from '../../src/app/[locale]/app/settings/security/page'
import type { Locale } from '../../src/i18n/locales'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
const mockSecurity = jest.fn<Promise<{ ways: AccountSecurity; sessions: ActiveSession[] }>, []>()

jest.mock('../../src/lib/security/read-security', () => ({ readSecurity: () => mockSecurity() }))
jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => Promise.resolve(mockAnn) }))
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/settings/security', useRouter: () => mockRouter }))

const mockAnn: Account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarUrl: null,
  language: 'en',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}

const sessions: ActiveSession[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    device: 'Mozilla/5.0 (Windows NT 10.0) Firefox/140.0',
    createdAt: '2026-12-12T10:00:00.000Z',
    lastUsedAt: '2026-12-15T10:00:00.000Z',
    current: true
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    device: 'node',
    createdAt: '2026-12-11T10:00:00.000Z',
    lastUsedAt: '2026-12-11T11:00:00.000Z',
    current: false
  }
]

const PLAIN: AccountSecurity = {
  password: true,
  passwordAllowed: false,
  google: { available: true, linked: false },
  authenticator: false
}
const CHANGED = { changed: true }

async function show(ways: Partial<AccountSecurity> = {}, notice?: string, locale: Locale = 'en'): Promise<void> {
  mockSecurity.mockResolvedValue({ ways: { ...PLAIN, ...ways }, sessions })
  renderIn(
    locale,
    await SecurityPage({
      params: Promise.resolve({ locale }),
      searchParams: Promise.resolve(notice === undefined ? {} : { notice })
    })
  )
}

const card = (name: string): BoundFunctions<typeof queries> => within(screen.getByRole('region', { name }))
const METHODS = 'Ways to sign in'
const APP = 'Authenticator app'
const SESSIONS = 'Where you are signed in'

describe('the security page', () => {
  it.each([
    ['en', 'Security', [METHODS, 'Email', 'Password', APP, SESSIONS]],
    ['uk', 'Безпека', ['Способи входу', 'Електронна пошта', 'Пароль', 'Застосунок для кодів', 'Де ви ввійшли']]
  ] as const)('has its five cards in %s', async (locale, title, cards) => {
    await show({}, undefined, locale)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(
      screen.getAllByRole('region').map((region) => within(region).getByRole('heading', { level: 2 }).textContent)
    ).toEqual(cards)
  })
})

describe('the email and the password', () => {
  it.each([
    ['en', 'Email and password', 'To change the email here, add a password first, above.', 'Ways to sign in'],
    ['uk', 'Пошта й пароль', 'спершу додайте пароль вище.', 'Способи входу']
  ] as const)(
    'give way to one card for an account of Google alone, under the card that adds a password, in %s',
    async (locale, title, text, methods) => {
      await show({ password: false, google: { available: true, linked: true } }, undefined, locale)

      const headings = screen.getAllByRole('region').map((region) => region.querySelector('h2')?.textContent)
      expect(headings.slice(0, 2)).toEqual([methods, title])
      expect(headings).toHaveLength(4)
      const only = screen.getByRole('region', { name: title })
      expect(only).toHaveTextContent(text)
      expect(only).toHaveTextContent('ann@example.com')
      expect(within(only).queryByRole('textbox')).not.toBeInTheDocument()
    }
  )
})

describe('the ways to sign in', () => {
  it('link Google through the API, and tell what came of it', async () => {
    await show({ google: { available: true, linked: true } }, 'google-linked')
    expect(card(METHODS).getByRole('status')).toHaveTextContent('Google is linked.')
  })

  it.each([
    ['google-other-account', 'has another email'],
    ['google-link-failed', 'Google was not linked. Try again.']
  ])('tell a linking that came to nothing (%s)', async (notice, text) => {
    await show({}, notice)

    expect(card(METHODS).getByRole('alert')).toHaveTextContent(text)
    expect(card(METHODS).getByRole('link', { name: 'Link Google' })).toHaveAttribute(
      'href',
      '/api/session/google?locale=en&link=true'
    )
  })

  it('tell nothing of a word they do not know, and show no Google where the environment has none', async () => {
    await show({ google: { available: false, linked: false } }, 'anything')

    expect(card(METHODS).queryByRole('alert')).not.toBeInTheDocument()
    expect(card(METHODS).queryByText('Google')).not.toBeInTheDocument()
    expect(card(METHODS).getByText('You can sign in with your email and password.')).toBeInTheDocument()
  })

  it('unlink Google, or tell why not', async () => {
    let refuse = true
    const asked = stubApi({
      'DELETE /api/account/sign-in-methods/google': () => (refuse ? refusal('last_sign_in_method', 409) : json(CHANGED))
    })
    await show({ google: { available: true, linked: true } }, 'google-linked')
    fireEvent.click(card(METHODS).getByRole('button', { name: 'Unlink Google' }))
    expect(await card(METHODS).findByRole('alert')).toHaveTextContent('This is the only way into your account')

    refuse = false
    fireEvent.click(card(METHODS).getByRole('button', { name: 'Unlink Google' }))
    await waitFor(() => {
      expect(card(METHODS).getByRole('status')).toHaveTextContent('Google is unlinked.')
    })
    expect(asked).toHaveLength(2)
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('add a password to an account made with Google, which is its only way in until then', async () => {
    const asked = stubApi({ 'POST /api/account/sign-in-methods/password': () => json(CHANGED) })
    await show(
      { password: false, passwordAllowed: true, google: { available: true, linked: true } },
      'google-confirmed'
    )
    const methods = card(METHODS)
    expect(methods.getByRole('status')).toHaveTextContent('Confirmed. Add the password within a few minutes.')
    expect(methods.getByRole('button', { name: 'Unlink Google' })).toBeDisabled()
    expect(methods.getByText('Google is your only way in now. Add a password to unlink it.')).toBeInTheDocument()
    expect(card(APP).getByText('It works with a password. Add one above first.')).toBeInTheDocument()

    const field = methods.getByLabelText('New password')
    fireEvent.change(field, { target: { value: 'short' } })
    fireEvent.click(methods.getByRole('button', { name: 'Add the password' }))
    expect(field).toHaveAccessibleDescription(/^Use at least 10 characters/)
    fireEvent.change(field, { target: { value: 'a long enough password' } })
    fireEvent.click(methods.getByRole('button', { name: 'Add the password' }))

    await waitFor(() => {
      expect(methods.getByRole('status')).toHaveTextContent('The password is added.')
    })
    expect(asked.map(({ body }) => body)).toEqual([{ password: 'a long enough password' }])
  })
})

describe('the confirmation with Google before a first password', () => {
  const GOOGLE_ONLY = { password: false, google: { available: true, linked: true } }

  it.each([
    [undefined, null],
    ['google-not-confirmed', 'That is not the Google account you sign in with here.'],
    ['google-confirm-failed', 'Google did not confirm it is you. Try again.']
  ])('is asked for in place of the password, with what came of one (%s)', async (notice, text) => {
    await show(GOOGLE_ONLY, notice)

    const alert = card(METHODS).queryByRole('alert')
    if (text === null) expect(alert).not.toBeInTheDocument()
    else expect(alert).toHaveTextContent(text)
    expect(card(METHODS).queryByLabelText('New password')).not.toBeInTheDocument()
    expect(card(METHODS).getByRole('link', { name: 'Confirm with Google' })).toHaveAttribute(
      'href',
      '/api/session/google?locale=en&confirm=true'
    )
  })

  it('is told no more once it is too old', async () => {
    await show(GOOGLE_ONLY, 'google-confirmed')
    expect(card(METHODS).queryByRole('status')).not.toBeInTheDocument()
  })

  it('is asked for again when the API finds it too old', async () => {
    stubApi({ 'POST /api/account/sign-in-methods/password': () => refusal('google_confirmation_needed', 403) })
    await show({ ...GOOGLE_ONLY, passwordAllowed: true })
    fireEvent.change(card(METHODS).getByLabelText('New password'), { target: { value: 'a long enough password' } })
    fireEvent.click(card(METHODS).getByRole('button', { name: 'Add the password' }))

    expect(await card(METHODS).findByRole('alert')).toHaveTextContent('The confirmation with Google is too old.')
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('the authenticator app', () => {
  it('is set up with the password, a QR code, the key by hand and the first code', async () => {
    const asked = stubApi({
      'POST /api/account/authenticator': () => json({ secret: 'ABCDEFGH' }),
      'POST /api/account/authenticator/confirm': () => json(CHANGED)
    })
    await show()
    const app = card(APP)
    expect(app.getByText('The second step is off.')).toBeInTheDocument()
    fireEvent.click(app.getByRole('button', { name: 'Set up the app' }))
    expect(app.getByLabelText('Your password')).toHaveAccessibleDescription('Enter your password')
    fireEvent.change(app.getByLabelText('Your password'), { target: { value: 'p' } })
    fireEvent.click(app.getByRole('button', { name: 'Set up the app' }))

    expect(await app.findByRole('img', { name: 'QR code for the authenticator app' })).toBeInTheDocument()
    expect(app.getByText('ABCD EFGH')).toBeInTheDocument()
    fireEvent.click(app.getByRole('button', { name: 'Turn the second step on' }))
    expect(app.getByLabelText('Code from the app')).toHaveAccessibleDescription('The code is six digits')
    fireEvent.change(app.getByLabelText('Code from the app'), { target: { value: '123456' } })
    fireEvent.click(app.getByRole('button', { name: 'Turn the second step on' }))

    expect(await app.findByRole('status')).toHaveTextContent('The next sign-in with your password asks for a code.')
    expect(asked.map(({ body }) => body)).toEqual([{ password: 'p' }, { code: '123456' }])
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
  })

  it('is left as it was when the person cancels', async () => {
    stubApi({ 'POST /api/account/authenticator': () => json({ secret: 'ABCDEFGH' }) })
    await show()
    const app = card(APP)
    fireEvent.change(app.getByLabelText('Your password'), { target: { value: 'p' } })
    fireEvent.click(app.getByRole('button', { name: 'Set up the app' }))
    fireEvent.click(await app.findByRole('button', { name: 'Cancel' }))

    expect(app.getByRole('button', { name: 'Set up the app' })).toBeInTheDocument()
    expect(app.queryByRole('img')).not.toBeInTheDocument()
  })

  it('is turned off for the password only', async () => {
    let right = false
    stubApi({
      'POST /api/account/authenticator/off': () => (right ? json(CHANGED) : refusal('current_password_refused'))
    })
    await show({ authenticator: true })
    const app = card(APP)
    const turnOff = (): void => {
      fireEvent.change(app.getByLabelText('Your password'), { target: { value: 'p' } })
      fireEvent.click(app.getByRole('button', { name: 'Turn the second step off' }))
    }
    turnOff()
    expect(await app.findByRole('alert')).toHaveTextContent('The current password is wrong.')
    right = true
    turnOff()

    expect(await app.findByRole('status')).toHaveTextContent('Your password alone signs you in.')
  })
})

describe('the sessions', () => {
  it('name the device and mark this one, in the time zone of the account', async () => {
    await show()
    const [own, other] = card(SESSIONS).getAllByRole('listitem')

    expect(own).toHaveTextContent('Firefox, Windows')
    expect(own).toHaveTextContent('This device')
    expect(own).toHaveTextContent('Last used Dec 15, 2026, 12:00 PM GMT+2')
    expect(other).toHaveTextContent('Unknown device')
    expect(other).not.toHaveTextContent('This device')
  })

  it('are ended one by one, this one with the way to the sign-in page', async () => {
    const asked = stubApi({
      'DELETE /api/account/sessions/00000000-0000-4000-8000-000000000001': () => json({ signedOut: true }),
      'DELETE /api/account/sessions/00000000-0000-4000-8000-000000000002': () => json({ signedOut: true })
    })
    await show()
    fireEvent.click(card(SESSIONS).getByRole('button', { name: 'Sign out: Unknown device' }))
    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1)
    })
    expect(mockRouter.replace).not.toHaveBeenCalled()

    fireEvent.click(card(SESSIONS).getByRole('button', { name: 'Sign out: Firefox, Windows' }))
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in')
    })
    expect(asked).toHaveLength(2)
  })

  it('are ended everywhere at once, or the failure is told', async () => {
    let up = false
    stubApi({
      'DELETE /api/account/sessions': () => (up ? json({ signedOut: true }) : refusal('internal', 500))
    })
    await show()
    fireEvent.click(card(SESSIONS).getByRole('button', { name: 'Sign out everywhere' }))
    expect(await card(SESSIONS).findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
    up = true
    fireEvent.click(card(SESSIONS).getByRole('button', { name: 'Sign out everywhere' }))

    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith('/en/sign-in')
    })
  })
})
