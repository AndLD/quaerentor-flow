import { cleanup, fireEvent, screen } from '@testing-library/react'
import { Children, isValidElement, type JSX, type ReactNode } from 'react'
import { ErrorReporting } from '../../src/components/errors/error-reporting'
import { ConsentProvider } from '../../src/components/consent/consent-provider'
import { LegalFooter } from '../../src/components/legal/legal-footer'
import UnknownPage from '../../src/app/[locale]/(site)/[...rest]/page'
import AdminPage from '../../src/app/[locale]/admin/page'
import ErrorPage from '../../src/app/[locale]/error'
import LocaleLayout, { generateMetadata, viewport } from '../../src/app/[locale]/layout'
import NotFoundPage from '../../src/app/[locale]/not-found'
import SiteLayout from '../../src/app/[locale]/(site)/layout'
import { messages } from '../../src/i18n/messages'
import { renderIn } from './render'

let mockSupportUrl: string | null = null
let mockUmami: { scriptUrl: string; websiteId: string } | null = null
let mockConsentCookie: string | undefined
let mockReporting: { dsn: string; version: string } | null = null

/** The element of a component inside the tree of a layout, without rendering its document and provider. */
function elementOf(node: ReactNode, type: unknown): ReactNode {
  if (!isValidElement<{ children?: ReactNode }>(node)) return null
  if (node.type === type) return node
  return (
    Children.toArray(node.props.children)
      .map((child) => elementOf(child, type))
      .find((found) => found !== null) ?? null
  )
}

const footerOf = (node: ReactNode): ReactNode => elementOf(node, LegalFooter)

let mockSearchSettings: { origin: string; token: string | null } | null = null
jest.mock('../../src/lib/site/search', () => ({ readSearchSettings: () => Promise.resolve(mockSearchSettings) }))
jest.mock('../../src/lib/site/support-link', () => ({ readSupportUrl: () => Promise.resolve(mockSupportUrl) }))
jest.mock('../../src/lib/analytics/umami', () => ({ readUmami: () => Promise.resolve(mockUmami) }))
jest.mock('../../src/lib/errors/read-reporting', () => ({ readReporting: () => Promise.resolve(mockReporting) }))
// The messages of the request are the shipped ones until an admin sets a text (task 14.10)
jest.mock('next-intl/server', () => ({
  getMessages: () => Promise.resolve(messages.uk),
  getLocale: () => Promise.resolve('en')
}))
jest.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: () => (mockConsentCookie === undefined ? undefined : { value: mockConsentCookie }) })
}))
jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

describe('the pages of the shell', () => {
  beforeEach(() => {
    mockSupportUrl = null
  })

  it.each([
    ['the admin area', <AdminPage key="admin" />, 'Admin area'],
    ['the not-found page', <NotFoundPage key="404" />, 'Page not found']
  ] satisfies [string, JSX.Element, string][])('show %s', (_name, page, heading) => {
    renderIn('en', page)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(heading)
  })

  it('wrap the public site in its layout', async () => {
    renderIn('en', await SiteLayout({ children: 'inside' }))

    // A visitor: the ways in, and the navigation (I-226)
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Documentation' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Cabinet' })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('inside')
    expect(screen.queryByRole('link', { name: 'Support us' })).not.toBeInTheDocument()
  })

  it('give the header the address of the "Support us" link once it is set (task 14.8)', async () => {
    mockSupportUrl = 'https://donate.example.test/flow'
    renderIn('en', await SiteLayout({ children: 'inside' }))

    expect(screen.getByRole('link', { name: 'Support us' })).toHaveAttribute('href', mockSupportUrl)
  })

  it('offers to try again after an error', () => {
    const reset = jest.fn()
    renderIn('uk', <ErrorPage error={new Error('broken')} reset={reset} />)

    fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }))

    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('answers not found for a path no page serves', async () => {
    await expect(
      UnknownPage({ params: Promise.resolve({ rest: ['no-such-page'] }), searchParams: Promise.resolve({}) })
    ).rejects.toThrow('NEXT_NOT_FOUND')
  })
})

describe('the root layout', () => {
  beforeEach(() => {
    mockUmami = null
    mockConsentCookie = undefined
  })

  afterEach(() => {
    mockSearchSettings = null
  })

  it("gives Search Console's verification tag only while the deployment has the token (task 14.13)", async () => {
    mockSearchSettings = { origin: 'https://flow.example.test', token: null }
    expect(await generateMetadata()).not.toHaveProperty('verification')

    mockSearchSettings = { origin: 'https://flow.example.test', token: 'abcdefghijklmnopqrstuvwxyz' }
    await expect(generateMetadata()).resolves.toMatchObject({ verification: { google: 'abcdefghijklmnopqrstuvwxyz' } })
  })

  it('names the service and gives the browser the page background of each theme', async () => {
    await expect(generateMetadata()).resolves.toEqual({
      title: 'Quaerentor Flow',
      appleWebApp: { title: 'Quaerentor Flow' }
    })
    expect(viewport.themeColor).toEqual([
      { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
      { media: '(prefers-color-scheme: dark)', color: '#0d1321' }
    ])
  })

  it('starts the reports of errors only once Sentry is set, with its address and the version (task 18.7)', async () => {
    const page = (): Promise<JSX.Element> =>
      LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'en' }) })
    expect(elementOf(await page(), ErrorReporting)).toBeNull()

    mockReporting = { dsn: 'https://0123456789abcdef@o1.ingest.de.sentry.io/2', version: '0.3.1' }
    const started = elementOf(await page(), ErrorReporting)
    expect(isValidElement(started) && started.props).toEqual(mockReporting)
    mockReporting = null
  })

  it('sets the language of the document', async () => {
    const element = await LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'en' }) })

    expect(element.props).toMatchObject({ lang: 'en' })
  })

  it('gives the footer the address of the "Support us" link once it is set (task 14.8)', async () => {
    mockSupportUrl = 'https://donate.example.test/flow'
    const element = await LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'en' }) })
    renderIn('en', footerOf(element))

    expect(screen.getByRole('link', { name: 'Support us' })).toHaveAttribute('href', mockSupportUrl)
  })

  it('shows the cookie notice only once Umami is set, and not again to a visitor who chose (task 14.12)', async () => {
    const page = async (): Promise<ReactNode> =>
      LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'en' }) })
    const render = (element: ReactNode): void => {
      renderIn('en', elementOf(element, ConsentProvider))
    }

    render(await page())
    expect(screen.queryByRole('region', { name: 'Cookies and measuring' })).not.toBeInTheDocument()
    cleanup()

    mockUmami = {
      scriptUrl: 'https://analytics.example.test/script.js',
      websiteId: '0b7c2f4e-2f3a-4a49-9f4c-6f1d0c1a2b3c'
    }
    render(await page())
    expect(screen.getByRole('region', { name: 'Cookies and measuring' })).toBeInTheDocument()
    cleanup()

    mockConsentCookie = encodeURIComponent(JSON.stringify({ v: 1, analytics: false }))
    document.cookie = `consent=${mockConsentCookie}; Path=/`
    render(await page())
    expect(screen.queryByRole('region', { name: 'Cookies and measuring' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cookie settings' })).toBeInTheDocument()
    document.cookie = 'consent=; Max-Age=0; Path=/'
  })

  it('answers not found for a language the site does not have', async () => {
    await expect(LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'ja' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
  })
})
