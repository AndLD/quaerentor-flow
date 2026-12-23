import { fireEvent, screen } from '@testing-library/react'
import { Children, isValidElement, type JSX, type ReactNode } from 'react'
import { LegalFooter } from '../../src/components/legal/legal-footer'
import UnknownPage from '../../src/app/[locale]/[...rest]/page'
import AdminPage from '../../src/app/[locale]/admin/page'
import ErrorPage from '../../src/app/[locale]/error'
import LocaleLayout, { generateMetadata, viewport } from '../../src/app/[locale]/layout'
import NotFoundPage from '../../src/app/[locale]/not-found'
import SiteLayout from '../../src/app/[locale]/(site)/layout'
import { renderIn } from './render'

let mockSupportUrl: string | null = null

/** The footer element inside the tree of a layout, without rendering its document and provider. */
function footerOf(node: ReactNode): ReactNode {
  if (!isValidElement<{ children?: ReactNode }>(node)) return null
  if (node.type === LegalFooter) return node
  return (
    Children.toArray(node.props.children)
      .map((child) => footerOf(child))
      .find((found) => found !== null) ?? null
  )
}

let mockSearchSettings: { origin: string; token: string | null } | null = null
jest.mock('../../src/lib/site/search', () => ({ readSearchSettings: () => Promise.resolve(mockSearchSettings) }))
jest.mock('../../src/lib/site/support-link', () => ({ readSupportUrl: () => Promise.resolve(mockSupportUrl) }))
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

    expect(screen.getByRole('link', { name: 'Cabinet' })).toBeInTheDocument()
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
    renderIn('uk', <ErrorPage reset={reset} />)

    fireEvent.click(screen.getByRole('button', { name: 'Спробувати ще раз' }))

    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('answers not found for a path no page serves', () => {
    expect(() => UnknownPage()).toThrow('NEXT_NOT_FOUND')
  })
})

describe('the root layout', () => {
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

  it('answers not found for a language the site does not have', async () => {
    await expect(LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'de' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
  })
})
