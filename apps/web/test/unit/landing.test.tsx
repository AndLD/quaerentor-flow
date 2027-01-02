import type { SiteWords } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { ExamplePost } from '../../src/components/landing/example-post'
import LandingPage, { generateMetadata } from '../../src/app/[locale]/(site)/page'
import { messages } from '../../src/i18n/messages'
import type { Testimonial } from '../../src/lib/site/testimonials'
import { renderIn } from './render'

const mockStatus = jest.fn<Promise<{ open: boolean; waitingList: boolean }>, []>()
let mockTestimonials: readonly Testimonial[] = []
let mockSupportUrl: string | null = null
let mockSocialProject: 'visible' | 'preview' | null = null
let mockBotsLibrary: 'visible' | 'preview' | null = null
let mockWords: SiteWords = {
  texts: {},
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos: [],
  introPlaces: []
}
let mockLocale: 'en' | 'uk' = 'en'
let mockPlanIds: readonly string[] | null = null

// The page is held at the content file's empty state; the filled state is a test of its own
jest.mock('../../src/lib/site/testimonials', () => ({
  get TESTIMONIALS() {
    return mockTestimonials
  }
}))

jest.mock('../../src/lib/site/content', () => ({
  readContentAccessOf: (key: string) => Promise.resolve(key === 'bots-library' ? mockBotsLibrary : mockSocialProject)
}))
jest.mock('../../src/lib/site/support-link', () => ({ readSupportUrl: () => Promise.resolve(mockSupportUrl) }))
jest.mock('../../src/lib/session/sign-up-status', () => ({ readSignUpStatus: () => mockStatus() }))
jest.mock('../../src/lib/plans/read-plans', () => ({
  readPlans: () =>
    mockPlanIds === null
      ? Promise.reject(new Error('The API does not answer'))
      : Promise.resolve({ plans: mockPlanIds.map((id) => ({ id })) })
}))
jest.mock('../../src/lib/site/site-words', () => ({ readLandingWords: () => Promise.resolve(mockWords) }))
jest.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(mockLocale),
  getTranslations: () => Promise.resolve((key: 'lead') => messages.en.Site[key])
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

beforeEach(() => {
  mockTestimonials = []
  mockSupportUrl = null
  mockSocialProject = null
  mockBotsLibrary = null
  mockWords = { texts: {}, questions: null, testimonials: null, samplesHidden: [], introVideos: [], introPlaces: [] }
  mockLocale = 'en'
  mockPlanIds = null
  mockStatus.mockResolvedValue({ open: true, waitingList: false })
})

describe('the plans of the landing page and the card "Contact sales" (task 17.10)', () => {
  const tiles = (): (string | null)[] =>
    within(screen.getByRole('region', { name: 'Plans' }))
      .getAllByRole('heading', { level: 3 })
      .map(({ textContent }) => textContent)

  it('leaves the card out while it is hidden, and when the plans cannot be asked for', async () => {
    mockPlanIds = ['free', 'plus', 'pro']
    const hidden = renderIn('en', await LandingPage())
    expect(tiles()).not.toContain('Contact sales')
    hidden.unmount()

    mockPlanIds = null
    renderIn('en', await LandingPage())
    expect(tiles()).not.toContain('Contact sales')
  })

  it('has the card once an admin shows it', async () => {
    mockPlanIds = ['free', 'plus', 'pro', 'custom']

    renderIn('en', await LandingPage())

    expect(tiles()).toContain('Contact sales')
  })
})

describe('the landing page', () => {
  it.each([
    [
      'en',
      'What you follow finds you',
      ['How it works', 'One service, any subject', 'What you get', 'Plans', 'Questions and answers', 'Read more']
    ],
    [
      'uk',
      'Те, за чим ви стежите, знайде вас',
      ['Як це працює', 'Один сервіс, будь-яка тема', 'Що ви отримуєте', 'Плани', 'Питання й відповіді', 'Читати далі']
    ]
  ] as const)('says the promise and has its sections in order, in %s', async (locale, promise, sections) => {
    renderIn(locale, await LandingPage())

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(promise)
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(sections)
    expect(screen.getByTestId('intro-video')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(10)
  })

  it('adds the testimonials between the features and the plans once the content file has an entry', async () => {
    mockTestimonials = [{ name: { uk: 'Олена', en: 'Olena' }, text: { uk: 'Чудово', en: 'Lovely' } }]
    renderIn('en', await LandingPage())

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'How it works',
      'One service, any subject',
      'What you get',
      'What people say',
      'Plans',
      'Questions and answers',
      'Read more'
    ])
    expect(screen.getByText('Lovely')).toBeInTheDocument()
  })

  it('shows the questions and answers that an admin set in the language of the page, and the shipped ones before', async () => {
    mockLocale = 'uk'
    mockWords = {
      texts: {},
      questions: [{ question: { uk: 'Що нового?', en: 'What is new?' }, answer: { uk: 'Усе.', en: 'Everything.' } }],
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    }
    renderIn('uk', await LandingPage())

    const questions = screen.getByRole('region', { name: 'Питання й відповіді' })
    expect(
      within(questions)
        .getAllByText(/./, { selector: 'summary' })
        .map((each) => each.textContent)
    ).toEqual(['Що нового?'])
    expect(within(questions).getByText('Усе.')).toBeInTheDocument()
  })

  it('shows the testimonials that an admin set, with the photo from the API, in place of the content file’s, and none for an empty list', async () => {
    mockTestimonials = [{ name: { uk: 'Файл', en: 'File' }, text: { uk: 'З файлу', en: 'From the file' } }]
    mockWords = {
      texts: {},
      questions: null,
      testimonials: [
        {
          name: { uk: 'Ганна', en: 'Hanna' },
          text: { uk: 'Добре', en: 'Good' },
          photo: 'site/00000000-0000-4000-8000-000000000000.jpg'
        }
      ],
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    }
    const { unmount } = renderIn('en', await LandingPage())

    expect(screen.getByText('Good')).toBeInTheDocument()
    expect(screen.queryByText('From the file')).not.toBeInTheDocument()
    expect(document.querySelector('img[src^="/api/files/site/"]')).toHaveAttribute(
      'src',
      '/api/files/site/00000000-0000-4000-8000-000000000000.jpg'
    )
    unmount()

    mockWords = { texts: {}, questions: null, testimonials: [], samplesHidden: [], introVideos: [], introPlaces: [] }
    renderIn('en', await LandingPage())
    expect(screen.queryByText('From the file')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'What people say' })).not.toBeInTheDocument()
  })

  it('links its plans to the page of the plans (task 14.7)', async () => {
    renderIn('en', await LandingPage())

    expect(
      within(screen.getByRole('region', { name: 'Plans' })).getByRole('link', {
        name: 'See the plans and their limits'
      })
    ).toHaveAttribute('href', '/en/plans')
  })

  it('gives the sections that the header’s menu leads to an address of their own (I-226)', async () => {
    const { container } = renderIn('en', await LandingPage())

    expect(container.querySelector('section#how')).toHaveAccessibleName('How it works')
    expect(container.querySelector('section#examples')).toHaveAccessibleName('One service, any subject')
  })

  it('has no examples section, and so no address for it, with every sample hidden and no bot marked (I-226)', async () => {
    mockWords = { ...mockWords, samplesHidden: ['news', 'prices', 'tickets'] }
    const { container } = renderIn('en', await LandingPage())

    expect(container.querySelector('#examples')).toBeNull()
    expect(container.querySelector('section#how')).not.toBeNull()
  })

  it('gives search engines the promise’s lead as its description', async () => {
    expect(await generateMetadata()).toEqual({ description: messages.en.Site.lead })
  })

  it('links to the documentation, and shows no card of the social project while it is hidden, nor testimonials or a support link yet', async () => {
    renderIn('en', await LandingPage())

    const more = screen.getByRole('region', { name: 'Read more' })
    expect(within(more).getByRole('link', { name: /Documentation/ })).toHaveAttribute('href', '/en/docs')
    expect(within(more).queryByRole('link', { name: /The social project/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/social project/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Support us/)).not.toBeInTheDocument()
  })

  it('links to the social project once it is visible, with no mark', async () => {
    mockSocialProject = 'visible'
    renderIn('en', await LandingPage())

    const more = screen.getByRole('region', { name: 'Read more' })
    expect(within(more).getByRole('link', { name: /The social project/ })).toHaveAttribute('href', '/en/social-project')
    expect(screen.queryByTestId('hidden-content-tag')).not.toBeInTheDocument()
  })

  it('shows the card to an admin who previews, marked as hidden from visitors', async () => {
    mockSocialProject = 'preview'
    renderIn('en', await LandingPage())

    expect(screen.getByRole('link', { name: /The social project/ })).toHaveAttribute('href', '/en/social-project')
    expect(screen.getByTestId('hidden-content-tag')).toHaveTextContent('Hidden from visitors')
  })

  it('has no card of the bots library while it is hidden (task 25.3)', async () => {
    renderIn('en', await LandingPage())

    expect(screen.queryByText(/bots library/i)).not.toBeInTheDocument()
  })

  it.each([
    ['en', 'Read more', /Bots library/, '/en/bots-library'],
    ['uk', 'Читати далі', /Бібліотека ботів/, '/uk/bots-library']
  ] as const)(
    'links to the bots library once it is visible, with no mark, in %s',
    async (locale, section, name, href) => {
      mockBotsLibrary = 'visible'
      mockLocale = locale
      renderIn(locale, await LandingPage())

      const more = screen.getByRole('region', { name: section })
      expect(within(more).getByRole('link', { name })).toHaveAttribute('href', href)
      expect(screen.queryByTestId('hidden-content-tag')).not.toBeInTheDocument()
    }
  )

  it('marks the card of the bots library as hidden from visitors for an admin who previews it', async () => {
    mockBotsLibrary = 'preview'
    renderIn('en', await LandingPage())

    expect(screen.getByRole('link', { name: /The bots library|Bots library/ })).toHaveAttribute(
      'href',
      '/en/bots-library'
    )
    expect(screen.getByTestId('hidden-content-tag')).toHaveTextContent('Hidden from visitors')
  })

  it.each([
    ['en', 'Support the project', 'Support us'],
    ['uk', 'Підтримайте проєкт', 'Підтримати нас']
  ] as const)(
    'closes with a "Support us" section in %s once its address is set (task 14.8)',
    async (locale, title, link) => {
      mockSupportUrl = 'https://donate.example.test/flow'
      renderIn(locale, await LandingPage())

      const headings = screen.getAllByRole('heading', { level: 2 })
      expect(headings.at(-1)).toHaveTextContent(title)
      const section = screen.getByRole('region', { name: title })
      expect(within(section).getByRole('link', { name: link })).toHaveAttribute(
        'href',
        'https://donate.example.test/flow'
      )
      expect(within(section).getByRole('link', { name: link })).toHaveAttribute('target', '_blank')
      expect(within(section).getByRole('link', { name: link })).toHaveAttribute('rel', 'noopener noreferrer')
    }
  )

  it('has no "Support us" section while its address is not set', async () => {
    renderIn('en', await LandingPage())

    expect(screen.queryByRole('region', { name: 'Support the project' })).not.toBeInTheDocument()
  })

  it('offers "Sign up" when the accounts open by themselves', async () => {
    renderIn('en', await LandingPage())

    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/en/sign-up')
    expect(screen.queryByText(/People are let in in turn/)).not.toBeInTheDocument()
  })

  it('offers "Join the waiting list" with what happens then, while the list is on', async () => {
    mockStatus.mockResolvedValue({ open: true, waitingList: true })
    renderIn('en', await LandingPage())

    expect(screen.getByRole('link', { name: 'Join the waiting list' })).toHaveAttribute('href', '/en/sign-up')
    expect(screen.getByText(/People are let in in turn/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('has no button while the sign-up is off, and keeps the rest', async () => {
    mockStatus.mockResolvedValue({ open: false, waitingList: false })
    renderIn('uk', await LandingPage())

    expect(screen.queryByRole('link', { name: 'Зареєструватися' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Долучитися до списку очікування' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })

  describe('the examples (task 21.11)', () => {
    afterEach(() => {
      document.cookie = 'example=; Path=/; Max-Age=0'
    })

    it.each([
      ['en', 'Technology news: 22 December', 'Make one like this', 'TechRepublic'],
      ['uk', 'Новини технологій: 22 грудня', 'Зробити такого самого', 'TechRepublic']
    ] as const)(
      'shows a post of a run for each example with its date and its sources linked, in %s',
      async (locale, header, make, source) => {
        renderIn(locale, await LandingPage())

        const post = screen.getByTestId('example-post-news')
        expect(post).toHaveTextContent(header)
        expect(post).toHaveTextContent(source)
        expect(
          within(post)
            .getAllByRole('link')
            .filter((link) => link.getAttribute('href')?.startsWith('https://'))
        ).toHaveLength(3)
        expect(within(post).getByRole('link', { name: make })).toHaveAttribute('href', `/${locale}/sign-up`)
        expect(post).toHaveTextContent(locale === 'en' ? /22 December 2026/ : /22 грудня 2026/)
        expect(screen.getByTestId('example-post-prices')).toBeInTheDocument()
        expect(screen.getByTestId('example-post-tickets')).toBeInTheDocument()
      }
    )

    it('keeps the example that is pressed, for the first setup', async () => {
      renderIn('en', await LandingPage())

      fireEvent.click(
        within(screen.getByTestId('example-post-tickets')).getByRole('link', { name: 'Make one like this' })
      )

      expect(document.cookie).toContain('example=tickets')
    })

    it('leaves the text of a post to the browser: the server writes a placeholder', () => {
      const html = renderToString(
        <NextIntlClientProvider locale="en" messages={messages.en}>
          <ExamplePost subject="news" signUpOpen />
        </NextIntlClientProvider>
      )

      expect(html).not.toContain('TechRepublic')
      expect(html).toContain('example-post-news')
    })

    it('shows the posts and no press while the sign-up is off', async () => {
      mockStatus.mockResolvedValue({ open: false, waitingList: false })
      renderIn('en', await LandingPage())

      expect(screen.getByTestId('example-post-news')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Make one like this' })).not.toBeInTheDocument()
    })
  })
})
