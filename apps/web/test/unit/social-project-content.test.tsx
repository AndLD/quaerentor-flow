import { fireEvent, screen, within } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import { SocialProjectPage } from '../../src/components/social-project/social-project-page'
import type { Locale } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { ABOUT_VIDEO_ID, ORGANISATION_LINKS, SOCIAL_PROJECT_MEDIA } from '../../src/lib/site/social-project'
import { renderIn } from './render'

let mockLocale: Locale = 'en'

jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve(mockLocale) }))
// The words an admin set are the test of the translator's own
jest.mock('../../src/lib/site/social-project-texts', () => ({
  socialProjectTranslator: () =>
    Promise.resolve(
      createTranslator({ locale: mockLocale, messages: messages[mockLocale], namespace: 'SocialProject' })
    )
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/social-project',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() })
}))

beforeEach(() => {
  mockLocale = 'en'
})

const LEADER = 'https://www.rozvitok.com.ua/pro-lidera/'

describe('the content of the social project’s page (task 14.2)', () => {
  it.each([
    ['en', 'People of Action', 'Mykola Mykolayovych Kukurika', 'Quaerentor Flow is an independent project.'],
    ['uk', 'Люди Дії', 'Микола Миколайович Кукуріка', 'Quaerentor Flow — незалежний проєкт.']
  ] as const)(
    'tells in %s what the project is, who speaks, how the service helps and that it is independent',
    async (locale, name, leader, independence) => {
      mockLocale = locale
      renderIn(locale, await SocialProjectPage())

      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name)
      expect(screen.getByRole('link', { name: leader })).toHaveAttribute('href', LEADER)
      const help = screen.getByTestId('service-help')
      expect(within(help).getAllByRole('listitem')).toHaveLength(1)
      expect(within(help).getByText(independence)).toBeInTheDocument()
      // It asks nothing of the visitor: no button before the video's, and no link that is a main action
      expect(screen.getAllByRole('button')).toHaveLength(1)
    }
  )

  it('names the organisation once in its words and links its website and social media, and no one else’s', async () => {
    renderIn('en', await SocialProjectPage())

    expect(screen.getByText(/Development and Social Justice Party/, { selector: 'p' })).toBeInTheDocument()
    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('https://') === true)
    expect(hrefs).toEqual([LEADER, ...ORGANISATION_LINKS.map(({ href }) => href)])
  })

  it.each(['uk', 'en', 'ru'] as const)(
    'puts the title of each video above its own player in %s, in one row of the two (I-182)',
    async (locale) => {
      mockLocale = locale
      const { SocialProject: words } = messages[locale]
      const { container } = renderIn(locale, await SocialProjectPage())

      const intro = screen.getByRole('heading', { level: 3, name: words.videos.introTitle })
      const about = screen.getByRole('heading', { level: 3, name: words.video.title })
      expect(intro.nextElementSibling?.tagName).toBe('VIDEO')
      expect(about.nextElementSibling?.querySelector('[data-testid="video-play"]')).not.toBeNull()
      // Neither title is a caption under its video, and the two columns share the rows of one grid
      expect(container.querySelector('figcaption')?.textContent).not.toBe(words.videos.introTitle)
      expect(intro.parentElement?.className).toContain('md:grid-rows-subgrid')
      expect(about.parentElement?.className).toContain('md:grid-rows-subgrid')
      expect(intro.parentElement?.parentElement).toBe(about.parentElement?.parentElement)
    }
  )

  it('shows the cover whole and the files from the content folder, and starts nothing by itself', async () => {
    renderIn('en', await SocialProjectPage())

    const cover = screen.getByRole('img', { name: /cover/ })
    expect(cover).toHaveAttribute('src', SOCIAL_PROJECT_MEDIA.cover)
    expect(cover.className).not.toMatch(/object-cover|rounded-full/)
    const video = screen.getByLabelText(/intro video/)
    expect(video).toHaveAttribute('src', SOCIAL_PROJECT_MEDIA.intro)
    expect(video).toHaveAttribute('controls')
    expect(video).not.toHaveAttribute('autoplay')
    expect(video).toHaveAttribute('preload', 'none')
    for (const file of Object.values(SOCIAL_PROJECT_MEDIA))
      expect(file).toMatch(/^\/content-media\/social-project\/[\w.-]+$/)
  })

  it.each(['uk', 'en'] as const)(
    'loads nothing of YouTube in %s until play is pressed, then the cookie-less host alone',
    async (locale) => {
      mockLocale = locale
      const { container } = renderIn(locale, await SocialProjectPage())

      expect(container.querySelector('iframe')).toBeNull()
      // Words and links name YouTube; nothing that the browser fetches does
      expect(container.innerHTML).not.toMatch(/(?:src|poster|srcset|data)="[^"]*(?:youtube|ytimg|googlevideo|google)/i)
      // The poster is ours
      expect(container.querySelector(`img[src="${SOCIAL_PROJECT_MEDIA.videoPoster}"]`)).not.toBeNull()

      fireEvent.click(screen.getByTestId('video-play'))
      const frame = container.querySelector('iframe')
      expect(frame?.getAttribute('src')).toMatch(
        new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${ABOUT_VIDEO_ID[locale]}\\?`)
      )
      expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
      expect(screen.queryByTestId('video-play')).not.toBeInTheDocument()
    }
  )

  it('tells before the press what the press loads, with a link to the privacy policy, and gives the English page a summary of the video', async () => {
    renderIn('en', await SocialProjectPage())

    expect(screen.getByText(/Nothing is loaded from YouTube until you press Play/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/en/privacy')
    expect(screen.getByText(/The video is in Ukrainian/)).toBeInTheDocument()
  })
})
