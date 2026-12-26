import Image from 'next/image'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import type { LandingVideo } from '@/lib/site/intro-video'
import { IntroPlayer } from './intro-player'

/**
 * The place of the intro video (Q17, I-166): the video that an admin set for the page's language, shown by its poster until it is pressed, and for a
 * language with none the picture and its caption. Either way the figure stays in its place and at its size, so the page around it does not move.
 */
export function Intro({ video = null }: { video?: LandingVideo | null }): JSX.Element {
  const t = useTranslations('Landing.intro')
  if (video !== null) return <IntroPlayer video={video} />
  return (
    <figure
      data-testid="intro-video"
      className="mx-auto flex aspect-video w-full max-w-2xl flex-col items-center justify-center gap-3 rounded-lg border bg-muted"
    >
      <Image src="/logo.png" alt="" width={96} height={96} unoptimized preload />
      <figcaption className="px-4 text-center text-sm text-muted-foreground">{t('caption')}</figcaption>
    </figure>
  )
}
