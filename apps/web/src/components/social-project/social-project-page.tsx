import { getLocale } from 'next-intl/server'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import type { Locale } from '@/i18n/locales'
import { SITE_PATH } from '@/lib/site/pages'
import { socialProjectTranslator } from '@/lib/site/social-project-texts'
import {
  ABOUT_VIDEO_ID,
  HELP_KEYS,
  LEADER_URL,
  ORGANISATION_LINKS,
  SOCIAL_PROJECT_MEDIA
} from '@/lib/site/social-project'
import { VideoPlayer } from './video-player'

const PEOPLE_KEYS = ['arms', 'economy', 'volunteers', 'sport'] as const

const LINK_CLASS = 'underline underline-offset-4'

/**
 * The content of the social project's page (task 14.2), read from the `SocialProject` messages, which the browser is never sent, with the texts that an admin set (task 14.10). The pictures
 * and videos are plain elements: the file route answers by who asks (14.14), and the image optimizer would keep a copy of a file. It asks
 * nothing of the visitor: no main button. The only link that leaves for another site is the organisation's own and the leader's page.
 */
export async function SocialProjectPage(): Promise<JSX.Element> {
  const t = await socialProjectTranslator()
  const locale = (await getLocale()) as Locale
  const media = SOCIAL_PROJECT_MEDIA

  return (
    <div className="flex flex-col gap-10">
      <section className="grid items-center gap-6 sm:grid-cols-[1fr_auto]">
        <div className="grid gap-3">
          <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{t('kicker')}</p>
          <h1 className="text-brand text-3xl sm:text-4xl">{t('name')}</h1>
          <p className="text-lg text-muted-foreground">{t('lead')}</p>
        </div>
        {/* The cover is shown whole, on purpose */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={media.cover}
          alt={t('coverAlt')}
          width={640}
          height={1137}
          className="mx-auto h-auto w-full max-w-56 rounded-lg border sm:max-w-64"
        />
      </section>

      <section aria-labelledby="about" className="grid gap-3">
        <h2 id="about" className="text-2xl font-semibold">
          {t('about.title')}
        </h2>
        <p>{t('about.run')}</p>
        <p>{t('about.peopleLead')}</p>
        <ul className="list-disc space-y-1 pl-6">
          {PEOPLE_KEYS.map((key) => (
            <li key={key}>{t(`about.people.${key}`)}</li>
          ))}
        </ul>
        <p>{t('about.hope')}</p>
      </section>

      <section aria-labelledby="videos" className="grid gap-4">
        <h2 id="videos" className="text-2xl font-semibold">
          {t('videos.title')}
        </h2>
        {/* One row of two columns on a tablet and a desktop: each column is two rows of the shared grid (a title, then its player), so the titles stand on one line and both players begin at the same height whatever the length of a title. On a phone the grid is a single column, and each title stays above its own player */}
        <div className="grid gap-x-6 gap-y-3 md:grid-cols-[14rem_1fr] md:grid-rows-[auto_1fr]">
          <div className="grid gap-3 md:row-span-2 md:grid-rows-subgrid">
            <h3 className="text-base font-semibold">{t('videos.introTitle')}</h3>
            {/* Nothing plays by itself: the visitor starts it, and the sound is theirs to turn on */}
            <video
              controls
              playsInline
              preload="none"
              poster={media.introPoster}
              src={media.intro}
              aria-label={t('videos.introLabel')}
              className="mx-auto aspect-[9/16] w-full max-w-56 self-start rounded-lg border bg-black md:mx-0"
            />
          </div>
          <div className="grid gap-3 md:row-span-2 md:grid-rows-subgrid">
            <h3 className="text-base font-semibold">{t('video.title')}</h3>
            <div className="grid content-start gap-3">
              <VideoPlayer
                videoId={ABOUT_VIDEO_ID[locale]}
                poster={media.videoPoster}
                title={t('video.frameTitle')}
                playLabel={t('video.play')}
                notice={
                  <>
                    {t('video.notice')}{' '}
                    <Link href={SITE_PATH.Privacy} className={LINK_CLASS}>
                      {t('video.privacy')}
                    </Link>
                  </>
                }
              />
              <p className="text-sm">
                {t('video.speaker')}:{' '}
                <a href={LEADER_URL} target="_blank" rel="noreferrer" className={LINK_CLASS}>
                  {t('video.leaderName')}
                </a>
                .
              </p>
              <p className="text-sm text-muted-foreground">{t('video.summary')}</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="help" data-testid="service-help" className="grid gap-3">
        <h2 id="help" className="text-2xl font-semibold">
          {t('help.title')}
        </h2>
        <p>{t('help.lead')}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {HELP_KEYS.map((key) => (
            <li key={key} className="rounded-lg border p-5">
              <span className="block text-lg font-semibold">{t(`help.${key}.title`)}</span>
              <span className="block text-sm text-muted-foreground">{t(`help.${key}.text`)}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t('independence')}</p>
      </section>

      <section aria-labelledby="organisation" className="grid gap-3">
        <h2 id="organisation" className="text-2xl font-semibold">
          {t('organisation.title')}
        </h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={media.organisationLogo}
          alt={t('organisation.logoAlt')}
          width={640}
          height={281}
          className="h-auto w-full max-w-xs rounded-lg border"
        />
        <p>{t('organisation.text')}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {ORGANISATION_LINKS.map(({ name, href }) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
