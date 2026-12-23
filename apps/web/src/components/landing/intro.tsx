import Image from 'next/image'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'

/**
 * The place of the intro video: a picture until the video exists (Q17). The video replaces the figure's content, so the page around it
 * stays as it is.
 */
export function Intro(): JSX.Element {
  const t = useTranslations('Landing.intro')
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
