import type { PublicBot, PublicRun } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { initialsOf } from '@/components/settings/avatar'
import { LOCALE_NAMES, localeOf } from '@/i18n/locales'
import { dayText } from '@/lib/bots-library/day'
import { COVER_CLASSES, NO_COVER_CLASSES } from '@/lib/bots-library/cover'
import { PublicBotChannels } from './public-bot-channels'
import { PublicBotRuns } from './public-bot-runs'
import { PublicBotSettings } from './public-bot-settings'
import { SafeImage } from './safe-image'

/**
 * The body of the public page of a bot (task 25.4): what everyone reads of it, made of the contract's `PublicBot` and its runs and nothing else, so
 * that the preview in the cabinet (task 25.2) shows the same page with the same data. The places of the actions that need a person (the button
 * that likes, task 25.5, and the one that copies, task 25.6) are named props and show nothing while they are not given.
 */
export function PublicBotView({
  bot,
  runs,
  historyHidden = false,
  likeAction,
  copyAction,
  reportAction,
  titleAs: Title = 'h1'
}: {
  bot: PublicBot
  runs: readonly PublicRun[]
  /** Its author shows no history of runs (I-199). */
  historyHidden?: boolean
  /** The place of the button that likes the bot (task 25.5). */
  likeAction?: ReactNode
  /** The place of the button that copies the bot (task 25.6). */
  copyAction?: ReactNode
  /** The way to report the bot to the service (task 25.9); the preview in the cabinet has none. */
  reportAction?: ReactNode
  /** The heading of the name: the page's own title, or a lower one where the page sits in another (the preview in the cabinet). */
  titleAs?: 'h1' | 'h3' | 'h4'
}): JSX.Element {
  const t = useTranslations('PublicBot')
  const locale = localeOf(useLocale())
  const { name, tags, description, image, coverImage, coverColor, author, likes, promoted, lastRunAt, publishedAt } =
    bot
  const coverClasses = coverColor === null ? NO_COVER_CLASSES : COVER_CLASSES[coverColor]
  return (
    <article className="grid grid-cols-[minmax(0,1fr)] gap-8" data-testid="public-bot">
      <header className="overflow-hidden rounded-lg border">
        <div className={`relative h-28 sm:h-44 ${coverClasses}`} data-testid="public-bot-cover">
          <SafeImage src={coverImage} alt="" className="size-full object-cover" fallback={null} />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-6">
          <div className="flex items-start gap-4">
            <div className="size-16 shrink-0 overflow-hidden rounded-lg border bg-muted sm:size-20">
              <SafeImage
                src={image}
                alt={t('imageAlt', { name })}
                className="size-full object-cover"
                fallback={
                  <span
                    aria-hidden="true"
                    className="flex size-full items-center justify-center text-xl font-medium text-muted-foreground"
                  >
                    {initialsOf(name, null)}
                  </span>
                }
              />
            </div>
            <div className="grid min-w-0 gap-1">
              <Title className="text-2xl font-semibold [overflow-wrap:anywhere]">{name}</Title>
              {promoted && (
                <p className="w-fit rounded-full bg-accent px-2.5 py-0.5 text-sm font-medium text-accent-foreground">
                  {t('promoted')}
                </p>
              )}
              {author !== null && (
                <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                  <span className="size-6 shrink-0 overflow-hidden rounded-full bg-accent">
                    <SafeImage
                      src={author.avatar}
                      alt=""
                      className="size-full object-cover"
                      fallback={
                        <span
                          aria-hidden="true"
                          className="flex size-full items-center justify-center text-xs font-medium text-accent-foreground"
                        >
                          {initialsOf(author.name, null)}
                        </span>
                      }
                    />
                  </span>
                  <span className="break-words">{t('by', { name: author.name })}</span>
                </p>
              )}
            </div>
          </div>
          {/* Near the top, on a phone too: right under the name and the author, before the figures and the tags */}
          <PublicBotChannels channels={bot.channels} />
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <li>{t('likes', { count: likes })}</li>
            <li>{t('language', { language: LOCALE_NAMES[bot.language] })}</li>
            <li>{lastRunAt === null ? t('neverRan') : t('lastRun', { day: dayText(lastRunAt, locale) })}</li>
            <li>{t('publishedOn', { day: dayText(publishedAt, locale) })}</li>
          </ul>
          {tags.length > 0 && (
            <ul aria-label={t('tagsLabel')} className="flex flex-wrap gap-1.5">
              {tags.map((tag, index) => (
                <li key={`${tag}-${String(index)}`} className="rounded-full border px-2.5 py-0.5 text-sm break-words">
                  {tag}
                </li>
              ))}
            </ul>
          )}
          {(likeAction !== undefined || copyAction !== undefined) && (
            <div className="flex flex-wrap gap-2" data-testid="public-bot-actions">
              {likeAction}
              {copyAction}
            </div>
          )}
        </div>
      </header>
      <section aria-labelledby="public-bot-about" className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <h2 id="public-bot-about" className="text-xl font-semibold">
          {t('about.title')}
        </h2>
        {description === '' ? (
          <p className="text-sm text-muted-foreground">{t('about.none')}</p>
        ) : (
          <p className="break-words whitespace-pre-line">{description}</p>
        )}
      </section>
      <PublicBotSettings settings={bot.settings} />
      <PublicBotRuns runs={runs} hidden={historyHidden} />
      {reportAction}
    </article>
  )
}
