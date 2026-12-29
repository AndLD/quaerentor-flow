'use client'

import { PlayIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type CSSProperties, type JSX, useState } from 'react'
import type { LandingPlace, LandingVideo } from '@/lib/site/intro-video'

/**
 * What the figure has (I-229, I-230): the shape of the player for a phone below the breakpoint `sm` and for a computer from it, both in the first HTML as
 * custom properties, so that the page does not move when the poster comes, when the video starts, or at the width where one takes the place of the other.
 * The player is at most as wide as the page (and 42rem on a computer), and at most as tall as the screen shows beneath the page's header, so that it is
 * whole with its controls; it is in the middle, and the video is whole in it, on black.
 */
const FIGURE_CLASSES =
  'relative mx-auto overflow-hidden rounded-lg border bg-black [aspect-ratio:var(--player-phone)] w-[min(100%,calc((100svh-8rem)*var(--player-phone)))] sm:[aspect-ratio:var(--player-computer)] sm:w-[min(100%,42rem,calc((100svh-8rem)*var(--player-computer)))]'

/** The width from which the page is a computer's or a tablet's: Tailwind's `sm`, which the figure's shapes switch at. */
const COMPUTER_WIDTH = '(min-width: 40rem)'

/**
 * The poster of the place that the screen shows (I-235). A language that has another video for a phone has two posters in the first HTML, in a `picture`,
 * so that the browser asks for the one that its width matches and never for the other; a shared video has one.
 */
function Poster({ video }: { video: LandingVideo }): JSX.Element {
  return (
    <picture className="contents">
      {video.computer.poster !== video.phone.poster && <source media={COMPUTER_WIDTH} srcSet={video.computer.poster} />}
      {/* The poster is a frame of the video, whole in its own proportions on the figure's black as the player is (I-225); the button describes it; the API serves it, not the optimizer, which would keep a copy */}
      <img src={video.phone.poster} alt="" className="size-full object-contain" />
    </picture>
  )
}

/** The video to play: the one of the screen at the press, which goes on while it plays, whatever the screen turns into. */
function placeNow(video: LandingVideo): LandingPlace {
  return window.matchMedia(COMPUTER_WIDTH).matches ? video.computer : video.phone
}

/**
 * The figure with the intro video (I-166): its poster and a button to play, and nothing of the video is asked for before the press. After it the
 * browser's own player takes the figure's place, with the subtitles of the page's language when there are some. A language that has another video for
 * a phone plays the one of the screen that is pressed on, and goes on with it when a phone is turned on its side.
 */
export function IntroPlayer({ video }: { video: LandingVideo }): JSX.Element {
  const t = useTranslations('Landing.intro')
  const [playing, setPlaying] = useState<LandingPlace | null>(null)
  return (
    <figure
      data-testid="intro-video"
      className={FIGURE_CLASSES}
      style={{ '--player-phone': video.phone.ratio, '--player-computer': video.computer.ratio } as CSSProperties}
    >
      {playing !== null ? (
        <video
          data-testid="intro-player"
          controls
          autoPlay
          playsInline
          preload="auto"
          poster={playing.poster}
          className="size-full bg-black object-contain"
        >
          <source src={playing.src} type={playing.type} />
          {playing.subtitles !== null && (
            <track
              kind="subtitles"
              src={playing.subtitles.src}
              srcLang={playing.subtitles.language}
              label={playing.subtitles.label}
              default
            />
          )}
        </video>
      ) : (
        <>
          <Poster video={video} />
          <button
            type="button"
            data-testid="intro-play"
            aria-label={t('play')}
            className="absolute inset-0 m-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={() => {
              setPlaying(placeNow(video))
            }}
          >
            <PlayIcon aria-hidden className="size-7" />
          </button>
        </>
      )}
    </figure>
  )
}
