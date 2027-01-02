import type { Account, LegalAcceptance, LegalDocument, LegalNotice } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import AcceptTermsPage from '../../src/app/[locale]/(account)/accept-terms/page'
import PrivacyPage, { generateMetadata as privacyMetadata } from '../../src/app/[locale]/(site)/privacy/page'
import TermsPage, { generateMetadata as termsMetadata } from '../../src/app/[locale]/(site)/terms/page'
import CookiesPage, { generateMetadata as cookiesMetadata } from '../../src/app/[locale]/(site)/cookies/page'
import type { Locale } from '../../src/i18n/locales'
import { firstLegalView, type LegalView } from '../../src/lib/legal/legal-content'
import { renderIn } from './render'

const mockSession = jest.fn<Promise<Account | null>, []>()
const mockNotice = jest.fn<Promise<LegalNotice>, []>()
const mockPage = jest.fn<LegalView, [LegalDocument, Locale]>()
const mockAcceptance = jest.fn<Promise<LegalAcceptance | null>, []>()

jest.mock('../../src/lib/session/read-session', () => ({ readSession: () => mockSession() }))
jest.mock('../../src/lib/legal/read-legal', () => ({
  readLegalNotice: () => mockNotice(),
  readLegalAcceptance: () => mockAcceptance(),
  readLegalPage: (document: LegalDocument, locale: Locale) => Promise.resolve(mockPage(document, locale))
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/terms',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  },
  notFound: () => {
    throw new Error('NOT FOUND')
  }
}))

const versions = { terms: '2026-12-22', privacy: '2026-12-22', cookies: '2026-12-23' }
const OWNER = { name: 'Test Owner', address: '1 Test Street', email: 'owner@example.test' }
const params = (locale: string): Promise<{ locale: string }> => Promise.resolve({ locale })
const ann = { id: 'a', email: 'ann@example.com', language: 'en' } as Account

beforeEach(() => {
  mockPage.mockImplementation(firstLegalView)
  mockSession.mockResolvedValue(ann)
  mockNotice.mockResolvedValue({ owner: OWNER, support: null, versions })
  mockAcceptance.mockResolvedValue({ accepted: false, published: true, versions })
})

describe('the pages of the terms of use and of the privacy policy', () => {
  it.each([
    ['terms', TermsPage, termsMetadata, 'en', 'Terms of use'],
    ['privacy', PrivacyPage, privacyMetadata, 'uk', 'Політика конфіденційності'],
    ['cookie notice', CookiesPage, cookiesMetadata, 'en', 'Cookie notice']
  ] as const)(
    'show the %s in the language of the address, with the owner the API names',
    async (_name, Page, metadata, locale, title) => {
      renderIn(locale, await Page({ params: params(locale) }))

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      expect(screen.getByText('Test Owner')).toBeInTheDocument()
      expect(await metadata({ params: params(locale) })).toEqual({ title })
    }
  )

  it('show the text an admin published, with its version, in place of the first version', async () => {
    const first = firstLegalView('terms', 'en')
    mockPage.mockReturnValue({
      text: { ...first.text, title: 'Terms of use, revised' },
      version: '2027-01-05',
      effectiveAt: '2027-01-05T00:00:00.000Z'
    })

    renderIn('en', await TermsPage({ params: params('en') }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terms of use, revised')
    expect(screen.getByText('Version of 2027-01-05')).toBeInTheDocument()
    expect(await termsMetadata({ params: params('en') })).toEqual({ title: 'Terms of use, revised' })
  })

  it('say that the service is not open yet while the API names no owner', async () => {
    mockNotice.mockResolvedValue({ owner: null, support: null, versions })
    renderIn('en', await TermsPage({ params: params('en') }))

    expect(screen.getByRole('status')).toHaveTextContent('not open yet')
  })

  it('do not exist in a language the site has not', async () => {
    await expect(TermsPage({ params: params('ja') })).rejects.toThrow('NOT FOUND')
    await expect(PrivacyPage({ params: params('ja') })).rejects.toThrow('NOT FOUND')
    await expect(CookiesPage({ params: params('ja') })).rejects.toThrow('NOT FOUND')
    expect(await cookiesMetadata({ params: params('ja') })).toEqual({})
    expect(await termsMetadata({ params: params('ja') })).toEqual({})
    expect(await privacyMetadata({ params: params('ja') })).toEqual({})
  })
})

describe('the page that asks for the acceptance', () => {
  const page = (next?: string): Promise<React.JSX.Element> =>
    AcceptTermsPage({ params: params('en'), searchParams: Promise.resolve(next === undefined ? {} : { next }) })

  it('shows its form to a user who has not accepted', async () => {
    renderIn('en', await page('/app'))

    expect(screen.getByRole('button', { name: 'Accept and go on' })).toBeInTheDocument()
  })

  it('sends a visitor to the sign-in, which brings them back with the page they came for', async () => {
    mockSession.mockResolvedValue(null)

    await expect(page()).rejects.toThrow('REDIRECT /en/sign-in?next=%2Faccept-terms')
    await expect(page('/admin')).rejects.toThrow('REDIRECT /en/sign-in?next=%2Faccept-terms%3Fnext%3D%252Fadmin')
  })

  it('sends a user who has nothing to accept where they were going, and ignores an address of another site', async () => {
    mockAcceptance.mockResolvedValue({ accepted: true, published: true, versions })
    await expect(page('/admin')).rejects.toThrow('REDIRECT /en/admin')
    await expect(page('https://example.com')).rejects.toThrow('REDIRECT /en/app')

    mockAcceptance.mockResolvedValue({ accepted: false, published: false, versions })
    await expect(page()).rejects.toThrow('REDIRECT /en/app')
    mockAcceptance.mockResolvedValue(null)
    await expect(page()).rejects.toThrow('REDIRECT /en/app')
  })
})
