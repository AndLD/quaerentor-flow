'use client'

import { PlayIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type CSSProperties, type JSX, useState } from 'react'
import type { LandingVideo } from '@/lib/site/intro-video'

/**
 * What the figure has (I-229, I-230): the shape of the player for a phone below the breakpoint `sm` and for a computer from it, both in the first HTML as
 * custom properties, so that the page does not move when the poster comes, when the video starts, or at the width where one takes the place of the other.
 * The player is at most as wide as the page (and 42rem on a computer), and at most as tall as the screen shows beneath the page's header, so that it is
 * whole with its controls; it is in the middle, and the video is whole in it, on black.
 */
const FIGURE_CLASSES =
  'relative mx-auto overflow-hidden rounded-lg border bg-black [aspect-ratio:var(--player-phone)] w-[min(100%,calc((100svh-8rem)*var(--player-phone)))] sm:[aspect-ratio:var(--player-computer)] sm:w-[min(100%,42rem,calc((100svh-8rem)*var(--player-computer)))]'

/**
 * The figure with the intro video (I-166): its poster and a button to play, and nothing of the video is asked for before the press. After it the
 * browser's own player takes the figure's place, with the subtitles of the page's language when there are some.
 */
export function IntroPlayer({ video }: { video: LandingVideo }): JSX.Element {
  const t = useTranslations('Landing.intro')
  const [playing, setPlaying] = useState(false)
  return (
    <figure
      data-testid="intro-video"
      className={FIGURE_CLASSES}
      style={{ '--player-phone': video.ratios.phone, '--player-computer': video.ratios.computer } as CSSProperties}
    >
      {playing ? (
        <video
          data-testid="intro-player"
          controls
          autoPlay
          playsInline
          preload="auto"
          poster={video.poster}
          className="size-full bg-black object-contain"
        >
          <source src={video.src} type={video.type} />
          {video.subtitles !== null && (
            <track
              kind="subtitles"
              src={video.subtitles.src}
              srcLang={video.subtitles.language}
              label={video.subtitles.label}
              default
            />
          )}
        </video>
      ) : (
        <>
          {/* The poster is a frame of the video, whole in its own proportions on the figure's black as the player is (I-225); the button describes it; the API serves it, not the optimizer, which would keep a copy */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={video.poster} alt="" className="size-full object-contain" />
          <button
            type="button"
            data-testid="intro-play"
            aria-label={t('play')}
            className="absolute inset-0 m-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={() => {
              setPlaying(true)
            }}
          >
            <PlayIcon aria-hidden className="size-7" />
          </button>
        </>
      )}
    </figure>
  )
}
