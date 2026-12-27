import type { PublicIntroVideo } from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { Intro } from '../../src/components/landing/intro'
import type { Locale } from '../../src/i18n/locales'
import { introVideoOf } from '../../src/lib/site/intro-video'
import { renderIn } from './render'

const video = (changes: Partial<PublicIntroVideo> = {}): PublicIntroVideo => ({
  id: '00000000-0000-4000-8000-000000000001',
  languages: ['uk', 'en'],
  type: 'video/mp4',
  video: 'site-videos/00000000-0000-4000-8000-0000000000a1.mp4',
  shape: { width: 1920, height: 1080 },
  computerPlayer: null,
  phonePlayer: null,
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
        ratios: { computer: 16 / 9, phone: 16 / 9 },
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
      expect(figure).toHaveClass('sm:[aspect-ratio:var(--player-computer)]')
    })

    it('shows the poster whole, in its own proportions, on the black of the figure, and the figure keeps its size (I-225)', () => {
      renderIn('en', <Intro video={introVideoOf([video()], 'en')} />)

      const figure = screen.getByTestId('intro-video')
      const poster = figure.querySelector('img') as HTMLImageElement
      // A vertical, a square or a 4:3 poster is never cropped; the empty sides are the black that the player has
      expect(poster).toHaveClass('object-contain', 'size-full')
      expect(poster).not.toHaveClass('object-cover')
      expect(figure).toHaveClass('bg-black', 'sm:[aspect-ratio:var(--player-computer)]')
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
      expect(screen.getByTestId('intro-video')).toHaveClass('sm:[aspect-ratio:var(--player-computer)]')
      expect(screen.queryByRole('button', { name: 'Відтворити відео' })).toBeNull()
    })

    describe('the shape of the player (I-229, I-230)', () => {
      const figureOf = (changes: Partial<PublicIntroVideo>): HTMLElement => {
        cleanup()
        renderIn('en', <Intro video={introVideoOf([video(changes)], 'en')} />)
        return screen.getByTestId('intro-video')
      }
      const ratiosOf = (figure: HTMLElement): { computer: string; phone: string } => ({
        computer: figure.style.getPropertyValue('--player-computer'),
        phone: figure.style.getPropertyValue('--player-phone')
      })

      it.each([
        ['a vertical video', { width: 1080, height: 1920 }, String(9 / 16)],
        ['a square one', { width: 1080, height: 1080 }, '1'],
        ['a wide one', { width: 1920, height: 1080 }, String(16 / 9)],
        ['one of 4:5', { width: 1080, height: 1350 }, '1'],
        ['one of 4:3', { width: 640, height: 480 }, String(16 / 9)],
        ['one of 3:4', { width: 480, height: 640 }, String(9 / 16)]
      ])(
        'has, on a phone, the player nearest to %s, and a wide one on a computer, from the first HTML on',
        (_name, shape, phone) => {
          const figure = figureOf({ shape })

          expect(ratiosOf(figure)).toEqual({ computer: String(16 / 9), phone })
          expect(figure).toHaveClass('[aspect-ratio:var(--player-phone)]', 'sm:[aspect-ratio:var(--player-computer)]')
        }
      )

      it('has what an admin chose, for a computer and a phone apart, whatever the video is', () => {
        const figure = figureOf({ shape: { width: 1920, height: 1080 }, computerPlayer: 'tall', phonePlayer: 'square' })

        expect(ratiosOf(figure)).toEqual({ computer: String(9 / 16), phone: '1' })
      })

      it('has one choice of an admin and the other worked out', () => {
        expect(ratiosOf(figureOf({ shape: { width: 1080, height: 1920 }, computerPlayer: 'square' }))).toEqual({
          computer: '1',
          phone: String(9 / 16)
        })
      })

      it('is wide on a phone where the shape is not known, as it always was', () => {
        expect(ratiosOf(figureOf({ shape: null }))).toEqual({ computer: String(16 / 9), phone: String(16 / 9) })
      })

      it('is whole on the screen on both: never taller than it shows beneath the header, and never wider than the page, nor than 42rem on a computer', () => {
        const { className } = figureOf({ shape: { width: 1080, height: 1920 } })

        expect(className).toContain('w-[min(100%,calc((100svh-8rem)*var(--player-phone)))]')
        expect(className).toContain('sm:w-[min(100%,42rem,calc((100svh-8rem)*var(--player-computer)))]')
        expect(className).toContain('mx-auto')
      })

      it('keeps its shape while the video plays, so that the page does not move at the press', () => {
        const figure = figureOf({ shape: { width: 1080, height: 1920 }, computerPlayer: 'tall' })
        const { className, style } = { className: figure.className, style: figure.getAttribute('style') }

        fireEvent.click(screen.getByRole('button', { name: 'Play the video' }))

        expect(screen.getByTestId('intro-video').className).toBe(className)
        expect(screen.getByTestId('intro-video').getAttribute('style')).toBe(style)
      })
    })

    it('has no track for a language with no subtitles of its own', () => {
      const { container } = renderIn('en', <Intro video={introVideoOf([video()], 'en')} />)

      fireEvent.click(screen.getByRole('button', { name: 'Play the video' }))

      expect(container.querySelector('video source')).not.toBeNull()
      expect(container.querySelector('track')).toBeNull()
    })
  })
})
