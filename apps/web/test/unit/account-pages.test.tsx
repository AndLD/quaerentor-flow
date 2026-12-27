import type { Account } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import AdminLayout from '../../src/app/[locale]/admin/layout'
import CabinetLayout from '../../src/app/[locale]/app/layout'
import AccountLayout from '../../src/app/[locale]/(account)/layout'
import DeletionPage from '../../src/app/[locale]/(account)/deletion/page'
import ConfirmEmailPage from '../../src/app/[locale]/(account)/confirm-email/page'
import ResetPasswordPage from '../../src/app/[locale]/(account)/reset-password/page'
import SignInPage from '../../src/app/[locale]/(account)/sign-in/page'
import SignUpPage from '../../src/app/[locale]/(account)/sign-up/page'
import WaitingPage from '../../src/app/[locale]/(account)/waiting/page'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockMethods = jest.fn<Promise<{ google: boolean }>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/session/sign-in-methods', () => ({ readSignInMethods: () => mockMethods() }))
const mockOpen = jest.fn<Promise<{ open: boolean; waitingList: boolean }>, []>()

jest.mock('../../src/lib/session/sign-up-status', () => ({ readSignUpStatus: () => mockOpen() }))
let mockLibrary: 'visible' | 'preview' | null = null
jest.mock('../../src/lib/site/content', () => ({ readContentAccessOf: () => Promise.resolve(mockLibrary) }))
jest.mock('next/headers', () => ({ cookies: () => Promise.resolve({ get: () => undefined }) }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/sign-in',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ann: Account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarUrl: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}

const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

beforeEach(() => {
  mockLibrary = null
  mockSession.mockResolvedValue(null)
  mockMethods.mockResolvedValue({ google: false })
  mockOpen.mockResolvedValue({ open: true, waitingList: false })
})

describe('the account pages', () => {
  it('sit in a narrow card with the brand, the language and a way to skip to it', async () => {
    renderIn('en', await AccountLayout({ children: 'inside' }))

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#content')
    expect(screen.getByRole('link', { name: 'Quaerentor Flow' })).toHaveAttribute('href', '/en')
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('inside')
    expect(screen.queryByTestId('library-link')).not.toBeInTheDocument()
  })

  it('link to the bots library in their header while the page is visible (task 25.3)', async () => {
    mockLibrary = 'visible'
    renderIn('en', await AccountLayout({ children: 'inside' }))

    expect(screen.getByRole('link', { name: 'Bots library' })).toHaveAttribute('href', '/en/bots-library')
  })

  it('show the confirmation of the email', () => {
    renderIn('en', <ConfirmEmailPage />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Confirm your email')
  })

  it('show the reset of the password', () => {
    renderIn('uk', <ResetPasswordPage />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Скидання пароля')
  })

  it('show the sign-in to a visitor, with the notice and the path of the area they came for', async () => {
    const page = await SignInPage({
      params: params('en'),
      searchParams: Promise.resolve({ next: '/app/bots', notice: 'confirmed' })
    })

    renderIn('en', page)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sign in')
    expect(screen.getByRole('status')).toHaveTextContent('Your email is confirmed.')
  })

  it('ignore a path that is of another site, and a notice that is not one', async () => {
    const page = await SignInPage({
      params: params('en'),
      searchParams: Promise.resolve({ next: '//example.com', notice: 'anything' })
    })

    renderIn('en', page)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('send a signed-in person from the sign-in and the sign-up to the cabinet, or to the path they came for, in the language of the page and not of their account (I-220)', async () => {
    mockSession.mockResolvedValue(ann)

    await expect(SignInPage({ params: params('en'), searchParams: Promise.resolve({}) })).rejects.toThrow(
      'REDIRECT /en/app'
    )
    await expect(
      SignInPage({ params: params('en'), searchParams: Promise.resolve({ next: '/en/admin' }) })
    ).rejects.toThrow('REDIRECT /en/admin')
    await expect(
      SignInPage({ params: params('en'), searchParams: Promise.resolve({ next: 'https://example.com' }) })
    ).rejects.toThrow('REDIRECT /en/app')
    await expect(SignUpPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/app')
    await expect(SignUpPage({ params: params('de') })).rejects.toThrow('REDIRECT /de/app')
  })

  it('say that the sign-up is closed, with no form, while the admins have closed it', async () => {
    mockOpen.mockResolvedValue({ open: false, waitingList: false })
    renderIn('en', await SignUpPage({ params: params('en') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('The sign-up is closed')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/sign-in')
  })

  it('give a person of the waiting list their waiting page, with the way out', async () => {
    mockSession.mockResolvedValue({ ...ann, access: 'waiting' })
    renderIn('uk', await WaitingPage({ params: params('uk') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ви в списку очікування')
    expect(screen.getByRole('button', { name: 'Вийти' })).toBeInTheDocument()
  })

  it('send a visitor from the waiting page to the sign-in, and an active account to its cabinet', async () => {
    await expect(WaitingPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/sign-in?next=%2Fwaiting')
    mockSession.mockResolvedValue(ann)
    await expect(WaitingPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/app')
  })

  it('give a person whose account is being deleted the day of the erasure, the export and the way to keep it', async () => {
    mockSession.mockResolvedValue({ ...ann, language: 'en', eraseAt: '2027-01-14T10:00:00.000Z' })
    renderIn('en', await DeletionPage({ params: params('en') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your account is being deleted')
    expect(screen.getByText(/Its data will be erased on January 14, 2027/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download my data' })).toHaveAttribute('href', '/api/account/export')
    expect(screen.getByRole('button', { name: 'Keep my account' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('send a visitor from the page of the deletion to the sign-in, and an account that is not being deleted to its cabinet', async () => {
    await expect(DeletionPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/sign-in?next=%2Fdeletion')
    mockSession.mockResolvedValue(ann)
    await expect(DeletionPage({ params: params('en') })).rejects.toThrow('REDIRECT /en/app')
  })

  it('show the sign-up to a visitor', async () => {
    renderIn('en', await SignUpPage({ params: params('en') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Create an account')
    expect(screen.queryByRole('link', { name: 'Continue with Google' })).not.toBeInTheDocument()
  })

  it('offer Google beside the password where the environment has it, back to where the person was going', async () => {
    mockMethods.mockResolvedValue({ google: true })

    renderIn('en', await SignInPage({ params: params('en'), searchParams: Promise.resolve({ next: '/app/settings' }) }))
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      '/api/session/google?locale=en&next=%2Fapp%2Fsettings'
    )
    renderIn('uk', await SignUpPage({ params: params('uk') }))
    expect(screen.getByRole('link', { name: 'Продовжити з Google' })).toHaveAttribute(
      'href',
      '/api/session/google?locale=uk'
    )
  })

  it('tell a person whom Google brought back without a session, as a failure', async () => {
    renderIn(
      'en',
      await SignInPage({ params: params('en'), searchParams: Promise.resolve({ notice: 'google-failed' }) })
    )

    expect(screen.getByRole('alert')).toHaveTextContent('The sign-in with Google did not go through')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('tell a person whose account has Google turned off to use their password', async () => {
    renderIn(
      'en',
      await SignInPage({ params: params('en'), searchParams: Promise.resolve({ notice: 'google-unlinked' }) })
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Google is turned off for this account.')
  })
})

describe('the cabinet and the admin area', () => {
  it('wraps the cabinet for a signed-in person, with their menu', async () => {
    mockSession.mockResolvedValue(ann)

    renderIn('en', await CabinetLayout({ children: 'inside', params: params('en') }))

    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/en/app')
    expect(screen.getByRole('main')).toHaveTextContent('inside')
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument()
  })

  it.each([
    ['the cabinet', CabinetLayout, '%2Fapp'],
    ['the admin area', AdminLayout, '%2Fadmin']
  ])('send a visitor with no session from %s to the sign-in page', async (_name, Layout, next) => {
    await expect(Layout({ children: 'inside', params: params('uk') })).rejects.toThrow(
      `REDIRECT /uk/sign-in?next=${next}`
    )
  })

  it('lets the failure of the API through, for the error page to show', async () => {
    mockSession.mockRejectedValue(new Error('The API answered 503'))

    await expect(CabinetLayout({ children: 'inside', params: params('en') })).rejects.toThrow('503')
  })
})
