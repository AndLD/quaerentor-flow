'use client'

import { type JSX, type ReactNode, useState } from 'react'

/**
 * The host of the player: YouTube's own for embeds that set no cookie until the visitor plays. Nothing of it is loaded before the press (no frame
 * is rendered until then); when a content security policy is added to the website, its `frame-src` names this host alone. It lives here, and not
 * with the page's other constants, because that module reads files and a client component must not import it.
 */
export const VIDEO_EMBED_HOST = 'https://www.youtube-nocookie.com'

/**
 * A YouTube video that loads nothing of YouTube until the visitor presses play: a poster from our own files and a button, and only after the
 * press the frame of the cookie-less host. The words are the page's (the browser is sent none of this page's messages), so they come as props.
 */
export function VideoPlayer({
  videoId,
  poster,
  title,
  playLabel,
  notice
}: {
  videoId: string
  poster: string
  title: string
  playLabel: string
  notice: ReactNode
}): JSX.Element {
  const [playing, setPlaying] = useState(false)
  return (
    <figure className="grid gap-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-black">
        {playing ? (
          <iframe
            title={title}
            src={`${VIDEO_EMBED_HOST}/embed/${videoId}?autoplay=1&rel=0&playsinline=1`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setPlaying(true)
            }}
            aria-label={`${playLabel}: ${title}`}
            data-testid="video-play"
            className="group absolute inset-0 size-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {/* A plain image: the file is served by the content route, whose answer depends on the visitor (task 14.14) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={poster} alt="" className="size-full object-cover" />
            <span className="absolute inset-0 grid place-items-center bg-black/20 transition group-hover:bg-black/30">
              <span className="grid size-16 place-items-center rounded-full bg-white/90 text-black shadow-lg">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-1 size-8 fill-current">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
          </button>
        )}
      </div>
      {!playing && <figcaption className="text-xs text-muted-foreground">{notice}</figcaption>}
    </figure>
  )
}
