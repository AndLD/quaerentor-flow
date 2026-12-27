'use client'

import { PlayIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type CSSProperties, type JSX, useState } from 'react'
import type { LandingVideo } from '@/lib/site/intro-video'

/**
 * What the figure has on a phone, below the breakpoint `sm` (I-229): the shape of the video, from the first HTML on, so that the page does not move when
 * the poster comes or the video starts; and at most what the screen shows beneath the page's header, so that the player is whole with its controls, and
 * narrower than the page where it is tall. From `sm` on it is the wide figure that it always was.
 */
const FIGURE_CLASSES =
  'relative mx-auto w-full overflow-hidden rounded-lg border bg-black max-sm:[aspect-ratio:var(--player-ratio)] max-sm:w-[min(100%,calc((100svh-8rem)*var(--player-ratio)))] sm:aspect-video sm:max-w-2xl'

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
      style={{ '--player-ratio': video.ratio } as CSSProperties}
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
