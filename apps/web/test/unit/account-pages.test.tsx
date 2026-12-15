import type { Account } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import AdminLayout from '../../src/app/[locale]/admin/layout'
import CabinetLayout from '../../src/app/[locale]/app/layout'
import AccountLayout from '../../src/app/[locale]/(account)/layout'
import ConfirmEmailPage from '../../src/app/[locale]/(account)/confirm-email/page'
import ResetPasswordPage from '../../src/app/[locale]/(account)/reset-password/page'
import SignInPage from '../../src/app/[locale]/(account)/sign-in/page'
import SignUpPage from '../../src/app/[locale]/(account)/sign-up/page'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockMethods = jest.fn<Promise<{ google: boolean }>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/session/sign-in-methods', () => ({ readSignInMethods: () => mockMethods() }))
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
  createdAt: '2026-12-12T10:00:00.000Z'
}

const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })

beforeEach(() => {
  mockSession.mockResolvedValue(null)
  mockMethods.mockResolvedValue({ google: false })
})

describe('the account pages', () => {
  it('sit in a narrow card with the brand, the language and a way to skip to it', () => {
    renderIn('en', <AccountLayout>inside</AccountLayout>)

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#content')
    expect(screen.getByRole('link', { name: 'Quaerentor Flow' })).toHaveAttribute('href', '/en')
    expect(screen.getByRole('navigation', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('inside')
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

  it('send a signed-in person from the sign-in and the sign-up to the cabinet, or to the path they came for', async () => {
    mockSession.mockResolvedValue(ann)

    await expect(SignInPage({ params: params('en'), searchParams: Promise.resolve({}) })).rejects.toThrow(
      'REDIRECT /uk/app'
    )
    await expect(
      SignInPage({ params: params('en'), searchParams: Promise.resolve({ next: '/en/admin' }) })
    ).rejects.toThrow('REDIRECT /uk/admin')
    await expect(
      SignInPage({ params: params('en'), searchParams: Promise.resolve({ next: 'https://example.com' }) })
    ).rejects.toThrow('REDIRECT /uk/app')
    await expect(SignUpPage({ params: params('en') })).rejects.toThrow('REDIRECT /uk/app')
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
})

describe('the cabinet and the admin area', () => {
  it.each([
    ['the cabinet', CabinetLayout, '/app', 'Overview'],
    ['the admin area', AdminLayout, '/admin', 'Overview']
  ])('wrap %s for a signed-in person, with their email and the way out', async (_name, Layout, path, link) => {
    mockSession.mockResolvedValue(ann)

    renderIn('en', await Layout({ children: 'inside', params: params('en') }))

    expect(screen.getByRole('link', { name: link })).toHaveAttribute('href', `/en${path}`)
    expect(screen.getByRole('main')).toHaveTextContent('inside')
    expect(screen.getByText('ann@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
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
