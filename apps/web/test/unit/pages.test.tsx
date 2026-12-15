import { fireEvent, screen } from '@testing-library/react'
import type { JSX } from 'react'
import UnknownPage from '../../src/app/[locale]/[...rest]/page'
import AdminPage from '../../src/app/[locale]/admin/page'
import CabinetPage from '../../src/app/[locale]/app/page'
import ErrorPage from '../../src/app/[locale]/error'
import LocaleLayout, { metadata, viewport } from '../../src/app/[locale]/layout'
import NotFoundPage from '../../src/app/[locale]/not-found'
import SiteLayout from '../../src/app/[locale]/(site)/layout'
import LandingPage from '../../src/app/[locale]/(site)/page'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

describe('the pages of the shell', () => {
  it.each([
    ['the landing page', <LandingPage key="landing" />, 'News that finds you'],
    ['the cabinet', <CabinetPage key="cabinet" />, 'Cabinet'],
    ['the admin area', <AdminPage key="admin" />, 'Admin area'],
    ['the not-found page', <NotFoundPage key="404" />, 'Page not found']
  ] satisfies [string, JSX.Element, string][])('show %s', (_name, page, heading) => {
    renderIn('en', page)

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(heading)
  })

  it('wrap the public site in its layout', () => {
    renderIn('en', <SiteLayout>inside</SiteLayout>)

    expect(screen.getByRole('link', { name: 'Cabinet' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('inside')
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
  it('names the service and gives the browser the page background of each theme', () => {
    expect(metadata).toMatchObject({ title: 'Quaerentor Flow', appleWebApp: { title: 'Quaerentor Flow' } })
    expect(viewport.themeColor).toEqual([
      { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
      { media: '(prefers-color-scheme: dark)', color: '#0d1321' }
    ])
  })

  it('sets the language of the document', async () => {
    const element = await LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'en' }) })

    expect(element.props).toMatchObject({ lang: 'en' })
  })

  it('answers not found for a language the site does not have', async () => {
    await expect(LocaleLayout({ children: 'page', params: Promise.resolve({ locale: 'de' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
  })
})
