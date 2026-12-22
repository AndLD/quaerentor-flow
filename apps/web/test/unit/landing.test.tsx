import { screen, within } from '@testing-library/react'
import LandingPage, { generateMetadata } from '../../src/app/[locale]/(site)/page'
import { messages } from '../../src/i18n/messages'
import { renderIn } from './render'

const mockStatus = jest.fn<Promise<{ open: boolean; waitingList: boolean }>, []>()

jest.mock('../../src/lib/session/sign-up-status', () => ({ readSignUpStatus: () => mockStatus() }))
jest.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: 'lead') => messages.en.Site[key])
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

beforeEach(() => {
  mockStatus.mockResolvedValue({ open: true, waitingList: false })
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

  it('gives search engines the promise’s lead as its description', async () => {
    expect(await generateMetadata()).toEqual({ description: messages.en.Site.lead })
  })

  it('links to the documentation and the social project, and shows no testimonials or support link yet', async () => {
    renderIn('en', await LandingPage())

    const more = screen.getByRole('region', { name: 'Read more' })
    expect(within(more).getByRole('link', { name: /Documentation/ })).toHaveAttribute('href', '/en/docs')
    expect(within(more).getByRole('link', { name: /The social project/ })).toHaveAttribute('href', '/en/social-project')
    expect(screen.queryByText(/Support us/)).not.toBeInTheDocument()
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
})
