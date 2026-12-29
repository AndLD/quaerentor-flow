import type { PublicIntroPlaces, PublicIntroVideo } from '@quaerentor/contracts'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { Intro } from '../../src/components/landing/intro'
import type { Locale } from '../../src/i18n/locales'
import { introVideoOf } from '../../src/lib/site/intro-video'
import { renderIn } from './render'

const FIRST = '00000000-0000-4000-8000-000000000001'
const SECOND = '00000000-0000-4000-8000-000000000002'

const video = (changes: Partial<PublicIntroVideo> = {}): PublicIntroVideo => ({
  id: FIRST,
  type: 'video/mp4',
  video: 'site-videos/00000000-0000-4000-8000-0000000000a1.mp4',
  shape: { width: 1920, height: 1080 },
  poster: 'site-videos/00000000-0000-4000-8000-0000000000a2.jpg',
  subtitles: { uk: 'site-videos/00000000-0000-4000-8000-0000000000a3.vtt' },
  ...changes
})

/** A video that a phone shows in place of the shared one: other files, and other subtitles. */
const phoneVideo = (changes: Partial<PublicIntroVideo> = {}): PublicIntroVideo =>
  video({
    id: SECOND,
    video: 'site-videos/00000000-0000-4000-8000-0000000000b1.webm',
    type: 'video/webm',
    poster: 'site-videos/00000000-0000-4000-8000-0000000000b2.jpg',
    shape: { width: 1080, height: 1920 },
    subtitles: { uk: 'site-videos/00000000-0000-4000-8000-0000000000b3.vtt' },
    ...changes
  })

const places = (
  language: PublicIntroPlaces['language'],
  computer: Partial<PublicIntroPlaces['computer']> = {},
  phone: Partial<PublicIntroPlaces['phone']> = {}
): PublicIntroPlaces => ({
  language,
  computer: { video: FIRST, player: null, ...computer },
  phone: { video: FIRST, player: null, ...phone }
})

/** The screen's width, which the player's shapes switch at: the test says which of the two the page is on. */
const screenIs = (width: 'computer' | 'phone'): void => {
  window.matchMedia = ((query: string) => ({
    matches: width === 'computer' && query === '(min-width: 40rem)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  })) as unknown as typeof window.matchMedia
}

describe('the intro video of the landing page (I-166, I-235)', () => {
  describe('which video a language shows', () => {
    it('is the shared video on both devices, with the subtitles of that language only', () => {
      const shared = video()

      const shown = introVideoOf([shared], [places('uk'), places('en')], 'uk')

      expect(shown).toEqual({
        computer: {
          id: shared.id,
          src: `/api/files/${shared.video}`,
          type: 'video/mp4',
          poster: `/api/files/${shared.poster}`,
          ratio: 16 / 9,
          subtitles: { src: `/api/files/${shared.subtitles.uk ?? ''}`, language: 'uk', label: 'Українська' }
        },
        phone: shown?.computer
      })
      // One video for two languages: the English page has the same video, and the Ukrainian subtitles are not its
      expect(introVideoOf([shared], [places('uk'), places('en')], 'en')).toMatchObject({
        computer: { id: shared.id, subtitles: null },
        phone: { id: shared.id, subtitles: null }
      })
    })

    it('is another video for a phone, or for a computer, and the shared one on the other device', () => {
      const shared = video()
      const other = phoneVideo()

      const forPhone = introVideoOf([shared, other], [places('uk', {}, { video: SECOND })], 'uk')
      const forComputer = introVideoOf([shared, other], [places('uk', { video: SECOND })], 'uk')

      expect(forPhone).toMatchObject({ computer: { id: FIRST }, phone: { id: SECOND, type: 'video/webm' } })
      expect(forPhone?.phone.poster).toBe(`/api/files/${other.poster}`)
      expect(forPhone?.phone.subtitles?.src).toBe(`/api/files/${other.subtitles.uk ?? ''}`)
      expect(forComputer).toMatchObject({ computer: { id: SECOND }, phone: { id: FIRST } })
    })

    it('has the player of each place: the admin’s choice, else the one worked out from the video of that place', () => {
      const wide = video({ shape: { width: 1920, height: 1080 } })
      const tall = phoneVideo({ shape: { width: 1080, height: 1920 } })

      // Nobody chose: a computer is wide, and a phone follows the video that it shows
      expect(introVideoOf([wide, tall], [places('uk', {}, { video: SECOND })], 'uk')).toMatchObject({
        computer: { ratio: 16 / 9 },
        phone: { ratio: 9 / 16 }
      })
      expect(introVideoOf([wide], [places('uk')], 'uk')).toMatchObject({
        computer: { ratio: 16 / 9 },
        phone: { ratio: 16 / 9 }
      })
      // The choice is for the place, whichever video it shows
      expect(
        introVideoOf([wide, tall], [places('uk', { player: 'tall' }, { video: SECOND, player: 'square' })], 'uk')
      ).toMatchObject({ computer: { ratio: 9 / 16 }, phone: { ratio: 1 } })
      expect(introVideoOf([wide], [places('uk', { player: 'square' })], 'uk')).toMatchObject({
        computer: { ratio: 1 },
        phone: { ratio: 16 / 9 }
      })
    })

    it('is none for a language whose texts are not written yet (one added later), whatever the places say', () => {
      expect(introVideoOf([video()], [places('uk')], 'xx' as Locale)).toBeNull()
    })

    it('is none for a language that shows no video, and the picture shows then', () => {
      expect(introVideoOf([], [], 'uk')).toBeNull()
      expect(introVideoOf([video()], [places('en')], 'uk')).toBeNull()
      // A place that names a video that the words do not hold is no place
      expect(introVideoOf([video()], [places('uk', {}, { video: SECOND })], 'uk')).toBeNull()
    })

    it('is each language’s own video when the languages have different ones', () => {
      const ukrainian = video({ id: '00000000-0000-4000-8000-0000000000b1' })
      const english = video({ id: '00000000-0000-4000-8000-0000000000b2', subtitles: {} })
      const both = [
        places('uk', { video: ukrainian.id }, { video: ukrainian.id }),
        places('en', { video: english.id }, { video: english.id })
      ]

      expect(introVideoOf([ukrainian, english], both, 'uk')?.computer.id).toBe(ukrainian.id)
      expect(introVideoOf([ukrainian, english], both, 'en')?.phone.id).toBe(english.id)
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
      const { container } = renderIn('en', <Intro video={introVideoOf([video()], [places('en')], 'en')} />)

      const figure = screen.getByTestId('intro-video')
      expect(figure.querySelector('img')).toHaveAttribute('src', expect.stringMatching(/a2\.jpg$/))
      expect(screen.getByRole('button', { name: 'Play the video' })).toBeInTheDocument()
      // No video element, no source, no track: nothing of the video is asked for, not even its first bytes
      expect(container.querySelector('video, source, track')).toBeNull()
      expect(figure).toHaveClass('sm:[aspect-ratio:var(--player-computer)]')
    })

    it('shows the poster whole, in its own proportions, on the black of the figure, and the figure keeps its size (I-225)', () => {
      renderIn('en', <Intro video={introVideoOf([video()], [places('en')], 'en')} />)

      const figure = screen.getByTestId('intro-video')
      const poster = figure.querySelector('img') as HTMLImageElement
      // A vertical, a square or a 4:3 poster is never cropped; the empty sides are the black that the player has
      expect(poster).toHaveClass('object-contain', 'size-full')
      expect(poster).not.toHaveClass('object-cover')
      expect(figure).toHaveClass('bg-black', 'sm:[aspect-ratio:var(--player-computer)]')
    })

    describe('the poster that the browser asks for (I-235)', () => {
      const sourceOf = (container: HTMLElement): HTMLSourceElement | null => container.querySelector('picture > source')

      it('is one poster for a shared video, with no other to choose from', () => {
        const { container } = renderIn('en', <Intro video={introVideoOf([video()], [places('en')], 'en')} />)

        expect(container.querySelector('picture')).not.toBeNull()
        expect(sourceOf(container)).toBeNull()
        expect(container.querySelectorAll('img')).toHaveLength(1)
      })

      it('is the poster of the computer’s video from the width of a computer, and the phone’s below it, in one picture, so that the browser loads one', () => {
        const other = phoneVideo()
        const { container } = renderIn(
          'en',
          <Intro video={introVideoOf([video(), other], [places('en', {}, { video: SECOND })], 'en')} />
        )

        expect(sourceOf(container)).toHaveAttribute('media', '(min-width: 40rem)')
        expect(sourceOf(container)).toHaveAttribute('srcset', expect.stringMatching(/a2\.jpg$/))
        expect(container.querySelector('picture > img')).toHaveAttribute('src', expect.stringMatching(/b2\.jpg$/))
        // The two are the page's first HTML, and no other poster, video or track is there
        expect(container.querySelectorAll('img, source')).toHaveLength(2)
        expect(container.querySelector('video, track')).toBeNull()
      })
    })

    describe('the video that plays', () => {
      const split = (): ReturnType<typeof introVideoOf> =>
        introVideoOf([video(), phoneVideo()], [places('uk', {}, { video: SECOND })], 'uk')

      it('plays in the page with the browser’s own controls and the subtitles of the language, after the press', () => {
        screenIs('computer')
        const { container } = renderIn('uk', <Intro video={introVideoOf([video()], [places('uk')], 'uk')} />)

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

      it('plays the video of a computer on a computer, with its own poster and subtitles', () => {
        screenIs('computer')
        const { container } = renderIn('uk', <Intro video={split()} />)

        fireEvent.click(screen.getByRole('button', { name: 'Відтворити відео' }))

        const player = container.querySelector('video') as HTMLVideoElement
        expect(player.querySelector('source')).toHaveAttribute('src', expect.stringMatching(/a1\.mp4$/))
        expect(player.getAttribute('poster')).toMatch(/a2\.jpg$/)
        expect(player.querySelector('track')?.getAttribute('src')).toMatch(/a3\.vtt$/)
      })

      it('plays the video of a phone on a phone, and goes on with it when the phone is turned on its side', () => {
        screenIs('phone')
        const { container } = renderIn('uk', <Intro video={split()} />)

        fireEvent.click(screen.getByRole('button', { name: 'Відтворити відео' }))
        const player = container.querySelector('video') as HTMLVideoElement
        expect(player.querySelector('source')).toHaveAttribute('src', expect.stringMatching(/b1\.webm$/))
        expect(player.querySelector('source')).toHaveAttribute('type', 'video/webm')
        expect(player.getAttribute('poster')).toMatch(/b2\.jpg$/)
        expect(player.querySelector('track')?.getAttribute('src')).toMatch(/b3\.vtt$/)

        // On its side the screen is as wide as a computer's: the figure takes that shape, and the video that plays stays
        screenIs('computer')
        fireEvent(window, new Event('resize'))
        expect(container.querySelector('video')).toBe(player)
        expect(container.querySelector('video source')).toHaveAttribute('src', expect.stringMatching(/b1\.webm$/))
      })
    })

    describe('the shape of the player (I-229, I-230, I-235)', () => {
      const figureOf = (words: PublicIntroVideo[], here: PublicIntroPlaces): HTMLElement => {
        cleanup()
        renderIn('en', <Intro video={introVideoOf(words, [here], 'en')} />)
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
          const figure = figureOf([video({ shape })], places('en'))

          expect(ratiosOf(figure)).toEqual({ computer: String(16 / 9), phone })
          expect(figure).toHaveClass('[aspect-ratio:var(--player-phone)]', 'sm:[aspect-ratio:var(--player-computer)]')
        }
      )

      it('has what an admin chose, for a computer and a phone apart, whatever the video is', () => {
        const figure = figureOf([video()], places('en', { player: 'tall' }, { player: 'square' }))

        expect(ratiosOf(figure)).toEqual({ computer: String(9 / 16), phone: '1' })
      })

      it('is wide on a phone where the shape is not known, as it always was', () => {
        expect(ratiosOf(figureOf([video({ shape: null })], places('en')))).toEqual({
          computer: String(16 / 9),
          phone: String(16 / 9)
        })
      })

      it('follows the video of each place: a vertical one for a phone beside a wide one for a computer', () => {
        const figure = figureOf([video(), phoneVideo()], places('en', {}, { video: SECOND }))

        expect(ratiosOf(figure)).toEqual({ computer: String(16 / 9), phone: String(9 / 16) })
      })

      it('is whole on the screen on both: never taller than it shows beneath the header, and never wider than the page, nor than 42rem on a computer', () => {
        const { className } = figureOf([video({ shape: { width: 1080, height: 1920 } })], places('en'))

        expect(className).toContain('w-[min(100%,calc((100svh-8rem)*var(--player-phone)))]')
        expect(className).toContain('sm:w-[min(100%,42rem,calc((100svh-8rem)*var(--player-computer)))]')
        expect(className).toContain('mx-auto')
      })

      it('keeps its shape while the video plays, so that the page does not move at the press', () => {
        screenIs('phone')
        const figure = figureOf([video({ shape: { width: 1080, height: 1920 } })], places('en', { player: 'tall' }))
        const { className, style } = { className: figure.className, style: figure.getAttribute('style') }

        fireEvent.click(screen.getByRole('button', { name: 'Play the video' }))

        expect(screen.getByTestId('intro-video').className).toBe(className)
        expect(screen.getByTestId('intro-video').getAttribute('style')).toBe(style)
      })
    })

    it('has no track for a language with no subtitles of its own', () => {
      screenIs('computer')
      const { container } = renderIn('en', <Intro video={introVideoOf([video()], [places('en')], 'en')} />)

      fireEvent.click(screen.getByRole('button', { name: 'Play the video' }))

      expect(container.querySelector('video source')).not.toBeNull()
      expect(container.querySelector('track')).toBeNull()
    })
  })
})
