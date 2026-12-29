import type { LandingSample, PublicBotCard, SiteWords } from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import LandingPage from '../../src/app/[locale]/(site)/page'
import { renderIn } from './render'

// The real bots on the landing page, before the samples written by hand, which an admin can hide (task 25.8)

const mockStatus = jest.fn<Promise<{ open: boolean; waitingList: boolean }>, []>()
const mockBots = jest.fn<Promise<readonly PublicBotCard[]>, []>()
let mockBotsLibrary: 'visible' | 'preview' | null = null
let mockHidden: LandingSample[] = []

jest.mock('../../src/lib/site/testimonials', () => ({ TESTIMONIALS: [] }))
jest.mock('../../src/lib/site/content', () => ({
  readContentAccessOf: (key: string) => Promise.resolve(key === 'bots-library' ? mockBotsLibrary : null)
}))
jest.mock('../../src/lib/site/support-link', () => ({ readSupportUrl: () => Promise.resolve(null) }))
jest.mock('../../src/lib/session/sign-up-status', () => ({ readSignUpStatus: () => mockStatus() }))
jest.mock('../../src/lib/bots-library/read-landing-bots', () => ({ readLandingBots: () => mockBots() }))
jest.mock('../../src/lib/site/site-words', () => ({
  readLandingWords: (): Promise<SiteWords> =>
    Promise.resolve({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: mockHidden,
      introVideos: [],
      introPlaces: []
    })
}))
jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('en') }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

const bot = (n: number, rest: Partial<PublicBotCard> = {}): PublicBotCard => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  name: `Real bot ${String(n)}`,
  tags: ['news'],
  description: 'Daily news.',
  language: 'en',
  image: null,
  coverImage: null,
  coverColor: null,
  lastRunDay: '2026-12-20',
  likes: n,
  promoted: false,
  ...rest
})

const SAMPLES = ['example-post-news', 'example-post-prices', 'example-post-tickets']
const sections = (): (string | null)[] =>
  screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)

beforeEach(() => {
  mockBotsLibrary = 'visible'
  mockHidden = []
  mockBots.mockReset()
  mockBots.mockResolvedValue([])
  mockStatus.mockResolvedValue({ open: true, waitingList: false })
})

describe('the landing page with real bots (task 25.8)', () => {
  it('is as before with no bot marked: the three samples, no bots, no headings between', async () => {
    renderIn('en', await LandingPage())

    expect(SAMPLES.every((id) => screen.queryByTestId(id) !== null)).toBe(true)
    expect(screen.queryByTestId('landing-bots')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Samples' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bots made by users' })).not.toBeInTheDocument()
  })

  it('puts the real bots before the samples, as cards of the library that link to their pages, with the note of the hand-written ones on the samples alone', async () => {
    mockBots.mockResolvedValue([bot(1), bot(2)])
    renderIn('en', await LandingPage())

    const bots = screen.getByTestId('landing-bots')
    const samples = screen.getByTestId('landing-samples')
    expect(bots.compareDocumentPosition(samples) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      within(bots)
        .getAllByTestId('bot-card')
        .map((card) => within(card).getByRole('heading').textContent)
    ).toEqual(['Real bot 1', 'Real bot 2'])
    expect(within(bots).getByRole('link', { name: 'Real bot 1' })).toHaveAttribute(
      'href',
      '/en/bots-library/00000000-0000-4000-8000-000000000001'
    )
    expect(within(bots).getByRole('link', { name: 'See all bots in the library' })).toHaveAttribute(
      'href',
      '/en/bots-library'
    )
    expect(within(bots).queryByText(/A post made by a run of a bot/)).not.toBeInTheDocument()
    expect(within(samples).getAllByText(/A post made by a run of a bot/)).toHaveLength(3)
    expect(screen.getByRole('heading', { level: 3, name: 'Bots made by users' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Samples' })).toBeInTheDocument()
    expect(within(bots).queryByTestId('bot-card-like')).not.toBeInTheDocument()
  })

  it('shows the count of likes on a card and no thumb to press, since a visitor has no session', async () => {
    mockBots.mockResolvedValue([bot(3, { likes: 3 })])
    renderIn('en', await LandingPage())

    const card = screen.getByTestId('bot-card')
    expect(within(card).getByTestId('bot-card-likes')).toHaveTextContent('3 likes')
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
  })

  it('leaves out the samples an admin hid, one by one, and keeps the others', async () => {
    mockHidden = ['prices']
    renderIn('en', await LandingPage())

    expect(screen.queryByTestId('example-post-prices')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Prices' })).not.toBeInTheDocument()
    expect(screen.getByTestId('example-post-news')).toBeInTheDocument()
    expect(screen.getByTestId('example-post-tickets')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Samples' })).not.toBeInTheDocument()
  })

  it('shows only the real bots when every sample is hidden, with no heading of the samples', async () => {
    mockHidden = ['news', 'prices', 'tickets']
    mockBots.mockResolvedValue([bot(1)])
    renderIn('en', await LandingPage())

    expect(screen.getByTestId('landing-bots')).toBeInTheDocument()
    expect(screen.queryByTestId('landing-samples')).not.toBeInTheDocument()
    expect(SAMPLES.some((id) => screen.queryByTestId(id) !== null)).toBe(false)
    expect(screen.queryByRole('heading', { level: 3, name: /Samples|Bots made by users/ })).not.toBeInTheDocument()
    expect(sections()).toContain('One service, any subject')
  })

  it('has no examples section at all with every sample hidden and no bot marked', async () => {
    mockHidden = ['news', 'prices', 'tickets']
    renderIn('en', await LandingPage())

    expect(sections()).toEqual(['How it works', 'What you get', 'Plans', 'Questions and answers', 'Read more'])
    expect(screen.queryByTestId('landing-bots')).not.toBeInTheDocument()
  })

  it('shows no real bot and asks for none while the bots library is hidden, with its link gone too', async () => {
    mockBotsLibrary = null
    mockBots.mockResolvedValue([bot(1)])
    renderIn('en', await LandingPage())

    expect(mockBots).not.toHaveBeenCalled()
    expect(screen.queryByTestId('landing-bots')).not.toBeInTheDocument()
    expect(screen.queryByText('Real bot 1')).not.toBeInTheDocument()
    expect(document.querySelector('a[href*="bots-library"]')).toBeNull()
    expect(SAMPLES.every((id) => screen.queryByTestId(id) !== null)).toBe(true)
  })

  it('shows the bots to an admin who previews the hidden library, under the notice that it is hidden', async () => {
    mockBotsLibrary = 'preview'
    mockBots.mockResolvedValue([bot(1)])
    renderIn('en', await LandingPage())

    const bots = screen.getByTestId('landing-bots')
    expect(within(bots).getByTestId('hidden-content-tag')).toBeInTheDocument()
  })

  it('shows the samples as today when the bots cannot be read', async () => {
    mockBots.mockResolvedValue([])
    renderIn('en', await LandingPage())

    expect(SAMPLES.every((id) => screen.queryByTestId(id) !== null)).toBe(true)
    expect(screen.queryByTestId('landing-bots')).not.toBeInTheDocument()
  })
})
