import type { PublicBotCard } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import SiteLayout from '../../src/app/[locale]/(site)/layout'
import { hasExamples } from '../../src/lib/site/pages'
import { renderIn } from './render'

let mockLibrary: 'visible' | null = null
let mockSocial: 'visible' | null = null
let mockSession: { email: string } | null = null
let mockSessionFails = false
let mockSignUpOpen = true
let mockHiddenSamples: readonly string[] = []
let mockBots: readonly PublicBotCard[] = []
let mockLocale = 'en'
const mockBotsAskedFor: string[] = []

jest.mock('../../src/lib/site/content', () => ({
  readContentAccessOf: (key: string) => Promise.resolve(key === 'bots-library' ? mockLibrary : mockSocial)
}))
jest.mock('../../src/lib/site/support-link', () => ({ readSupportUrl: () => Promise.resolve(null) }))
jest.mock('../../src/lib/session/read-session', () => ({
  readSession: () => (mockSessionFails ? Promise.reject(new Error('down')) : Promise.resolve(mockSession))
}))
jest.mock('../../src/lib/session/sign-up-status', () => ({
  readSignUpStatus: () => Promise.resolve({ open: mockSignUpOpen, waitingList: false })
}))
jest.mock('../../src/lib/site/site-words', () => ({
  readLandingWords: () =>
    Promise.resolve({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: mockHiddenSamples,
      introVideos: [],
      introPlaces: []
    })
}))
jest.mock('../../src/lib/bots-library/read-landing-bots', () => ({
  readLandingBots: (language: string) => {
    mockBotsAskedFor.push(language)
    return Promise.resolve(mockBots)
  }
}))
jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve(mockLocale) }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

beforeEach(() => {
  mockLibrary = null
  mockSocial = null
  mockSession = null
  mockSessionFails = false
  mockSignUpOpen = true
  mockHiddenSamples = []
  mockBots = []
  mockLocale = 'en'
  mockBotsAskedFor.length = 0
})

const header = (): HTMLElement => screen.getByRole('banner')

/** The paths of the entries of the menu "Services", opened as a keyboard opens it. */
function servicesPaths(): (string | null)[] {
  const button = within(header()).getByRole('button', { name: 'Services' })
  button.focus()
  fireEvent.keyDown(button, { key: 'Enter' })
  const paths = within(screen.getByRole('menu'))
    .getAllByRole('menuitem')
    .map((item) => item.getAttribute('href'))
  fireEvent.keyDown(screen.getAllByRole('menuitem')[0] as HTMLElement, { key: 'Escape' })
  return paths
}

describe('the layout of the public pages: what it tells the header (I-226)', () => {
  it('offers the ways in to a visitor, and "Cabinet" to a person who is signed in', async () => {
    const visitor = renderIn('en', await SiteLayout({ children: 'page' }))
    expect(within(header()).getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(within(header()).queryByRole('link', { name: 'Cabinet' })).not.toBeInTheDocument()
    visitor.unmount()

    mockSession = { email: 'ann@example.com' }
    renderIn('en', await SiteLayout({ children: 'page' }))
    expect(within(header()).getByRole('link', { name: 'Cabinet' })).toBeInTheDocument()
    expect(within(header()).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('treats an API that does not say who is signed in as no one, and a closed sign-up as no "Sign up"', async () => {
    mockSessionFails = true
    mockSignUpOpen = false
    renderIn('en', await SiteLayout({ children: 'page' }))

    expect(within(header()).getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(within(header()).queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('has the bots library and the social project only while the visitor may open them', async () => {
    const hidden = renderIn('en', await SiteLayout({ children: 'page' }))
    expect(servicesPaths()).not.toContain('/en/social-project')
    expect(header().innerHTML).not.toMatch(/bots-library|social-project/)
    hidden.unmount()

    mockLibrary = 'visible'
    mockSocial = 'visible'
    renderIn('en', await SiteLayout({ children: 'page' }))
    expect(within(header()).getByRole('link', { name: 'Bots library' })).toBeInTheDocument()
    expect(servicesPaths()).toContain('/en/social-project')
  })

  it('leaves "Use cases" out while every sample is hidden and no bot is marked, and has it for a marked bot the visitor may see', async () => {
    mockHiddenSamples = ['news', 'prices', 'tickets']
    const none = renderIn('en', await SiteLayout({ children: 'page' }))
    expect(servicesPaths()).toEqual(['/en#how'])
    none.unmount()

    // A marked bot counts only while the library is visible to the visitor
    mockBots = [{ id: 'b1' } as PublicBotCard]
    const hiddenLibrary = renderIn('en', await SiteLayout({ children: 'page' }))
    expect(servicesPaths()).toEqual(['/en#how'])
    hiddenLibrary.unmount()

    mockLibrary = 'visible'
    renderIn('en', await SiteLayout({ children: 'page' }))
    expect(servicesPaths()).toEqual(['/en#how', '/en#examples'])
  })

  it('asks for the bots of the page’s language, since the landing page shows the list of that language (I-234)', async () => {
    mockLibrary = 'visible'
    mockLocale = 'pl'
    mockHiddenSamples = ['news', 'prices', 'tickets']
    renderIn('pl', await SiteLayout({ children: 'page' }))

    expect(mockBotsAskedFor).toEqual(['pl'])
  })
})

describe('whether the landing page has its examples section', () => {
  it('is so with a marked bot or a sample that is shown, and not with neither', () => {
    expect(hasExamples(0, [])).toBe(true)
    expect(hasExamples(0, ['news', 'prices'])).toBe(true)
    expect(hasExamples(2, ['news', 'prices', 'tickets'])).toBe(true)
    expect(hasExamples(0, ['news', 'prices', 'tickets'])).toBe(false)
  })
})
