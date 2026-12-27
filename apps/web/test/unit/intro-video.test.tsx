import type { PublicIntroVideo } from '@quaerentor/contracts'
import { fireEvent, screen, within } from '@testing-library/react'
import { Intro } from '../../src/components/landing/intro'
import type { Locale } from '../../src/i18n/locales'
import { introVideoOf } from '../../src/lib/site/intro-video'
import { renderIn } from './render'

const video = (changes: Partial<PublicIntroVideo> = {}): PublicIntroVideo => ({
  id: '00000000-0000-4000-8000-000000000001',
  languages: ['uk', 'en'],
  type: 'video/mp4',
  video: 'site-videos/00000000-0000-4000-8000-0000000000a1.mp4',
  poster: 'site-videos/00000000-0000-4000-8000-0000000000a2.jpg',
  subtitles: { uk: 'site-videos/00000000-0000-4000-8000-0000000000a3.vtt' },
  ...changes
})

describe('the intro video of the landing page (I-166)', () => {
  describe('which video a language shows', () => {
    it('is the video that has the language, with the subtitles of that language only', () => {
      const shared = video()

      expect(introVideoOf([shared], 'uk')).toEqual({
        id: shared.id,
        src: `/api/files/${shared.video}`,
        type: 'video/mp4',
        poster: `/api/files/${shared.poster}`,
        subtitles: { src: `/api/files/${shared.subtitles.uk ?? ''}`, language: 'uk', label: 'Українська' }
      })
      // One video for two languages: the English page has the same video, and the Ukrainian subtitles are not its
      expect(introVideoOf([shared], 'en')).toMatchObject({ id: shared.id, subtitles: null })
    })

    it('is none for a language whose texts are not written yet (one added later), whatever a video says', () => {
      expect(introVideoOf([video({ languages: ['uk'] })], 'xx' as Locale)).toBeNull()
    })

    it('is none for a language that no video has, and the picture shows then', () => {
      expect(introVideoOf([], 'uk')).toBeNull()
      expect(introVideoOf([video({ languages: ['en'] })], 'uk')).toBeNull()
    })

    it('is each language’s own video when the languages have different ones', () => {
      const ukrainian = video({ id: '00000000-0000-4000-8000-0000000000b1', languages: ['uk'] })
      const english = video({ id: '00000000-0000-4000-8000-0000000000b2', languages: ['en'], subtitles: {} })

      expect(introVideoOf([ukrainian, english], 'uk')?.id).toBe(ukrainian.id)
      expect(introVideoOf([ukrainian, english], 'en')?.id).toBe(english.id)
    })
  })

  describe('the figure', () => {
    it('shows the picture and its caption for a language with no video, as it was', () => {
      renderIn('en', <Intro video={null} />)

      const figure = screen.getByTestId('intro-video')
      expect(within(figure).getByText('The intro video is on its way.')).toBeInTheDocument()
      expect(figure.querySelector('video')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Play the video' })).toBeNull()
    })

    it('shows the picture when it is given no video at all', () => {
      renderIn('en', <Intro />)

      expect(screen.getByText('The intro video is on its way.')).toBeInTheDocument()
    })

    it('shows the poster and a button to play, and asks for nothing of the video before the press', () => {
      const { container } = renderIn('en', <Intro video={introVideoOf([video()], 'en')} />)

      const figure = screen.getByTestId('intro-video')
      expect(figure.querySelector('img')).toHaveAttribute('src', expect.stringMatching(/a2\.jpg$/))
      expect(screen.getByRole('button', { name: 'Play the video' })).toBeInTheDocument()
      // No video element, no source, no track: nothing of the video is asked for, not even its first bytes
      expect(container.querySelector('video, source, track')).toBeNull()
      expect(figure.className).toContain('aspect-video')
    })

    it('shows the poster whole, in its own proportions, on the black of the figure, and the figure keeps its size (I-225)', () => {
      renderIn('en', <Intro video={introVideoOf([video()], 'en')} />)

      const figure = screen.getByTestId('intro-video')
      const poster = figure.querySelector('img') as HTMLImageElement
      // A vertical, a square or a 4:3 poster is never cropped; the empty sides are the black that the player has
      expect(poster).toHaveClass('object-contain', 'size-full')
      expect(poster).not.toHaveClass('object-cover')
      expect(figure).toHaveClass('bg-black', 'aspect-video', 'max-w-2xl')
    })

    it('plays in the page with the browser’s own controls and the subtitles of the language, after the press', () => {
      const { container } = renderIn('uk', <Intro video={introVideoOf([video()], 'uk')} />)

      fireEvent.click(screen.getByRole('button', { name: 'Відтворити відео' }))

      const player = container.querySelector('video') as HTMLVideoElement
      expect(player).not.toBeNull()
      expect(player.controls).toBe(true)
      expect(player.getAttribute('poster')).toMatch(/a2\.jpg$/)
      expect(player.querySelector('source')).toHaveAttribute('src', expect.stringMatching(/a1\.mp4$/))
      expect(player.querySelector('source')).toHaveAttribute('type', 'video/mp4')
      const track = player.querySelector('track') as HTMLTrackElement
      expect(track.getAttribute('src')).toMatch(/a3\.vtt$/)
      expect(track.getAttribute('srclang')).toBe('uk')
      expect(screen.getByTestId('intro-video').className).toContain('aspect-video')
      expect(screen.queryByRole('button', { name: 'Відтворити відео' })).toBeNull()
    })

    it('has no track for a language with no subtitles of its own', () => {
      const { container } = renderIn('en', <Intro video={introVideoOf([video()], 'en')} />)

      fireEvent.click(screen.getByRole('button', { name: 'Play the video' }))

      expect(container.querySelector('video source')).not.toBeNull()
      expect(container.querySelector('track')).toBeNull()
    })
  })
})
