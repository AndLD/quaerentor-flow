'use client'

import { LONGEST_INTRO_VIDEOS, type AdminIntroVideos } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { IntroVideoAdd } from './intro-video-add'
import { IntroVideoCard } from './intro-video-card'

/**
 * The intro video of the landing page, for each language of the website (I-166): the list of videos, each with the languages that show it, and the
 * form that adds one. With no file storage configured the section says so and offers no upload. The list is what the API answered last, so that
 * a change made by another admin shows after the next save or load.
 */
export function IntroVideosEditor({ initial }: { initial: AdminIntroVideos }): JSX.Element {
  const t = useTranslations('AdminWebsite.videos')
  const [list, setList] = useState(initial)
  const [saved, setSaved] = useState<string | null>(null)
  const change = (next: AdminIntroVideos, savedId?: string): void => {
    setList(next)
    setSaved(savedId ?? null)
  }
  return (
    <section
      aria-labelledby="intro-videos-title"
      data-testid="intro-videos"
      className="grid min-w-0 gap-4 rounded-xl border bg-card p-4"
    >
      <h2 id="intro-videos-title" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      {!list.keeps ? (
        <p role="status">{t('noStorage')}</p>
      ) : (
        <>
          {list.videos.length === 0 ? (
            <p className="text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul aria-label={t('listLabel')} className="grid min-w-0 gap-4">
              {list.videos.map((video) => (
                // A video that was saved again is a new card, so that what it shows is what the API kept
                <IntroVideoCard
                  key={JSON.stringify(video)}
                  video={video}
                  others={list.videos.filter(({ id }) => id !== video.id)}
                  revision={list.revision ?? 0}
                  justSaved={saved === video.id}
                  onChange={change}
                />
              ))}
            </ul>
          )}
          <IntroVideoAdd full={list.videos.length >= LONGEST_INTRO_VIDEOS} onAdded={change} />
        </>
      )}
    </section>
  )
}
