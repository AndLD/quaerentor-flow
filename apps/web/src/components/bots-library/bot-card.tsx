import { COVER_COLOR, type CoverColor, type PublicBotCard } from '@quaerentor/contracts'
import { ThumbsUpIcon } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { Link } from '@/i18n/navigation'
import { LOCALE_NAMES } from '@/i18n/locales'
import { cn } from '@/lib/utils'
import { CardImage } from './card-image'

/** The path of the page of a bot of the library (task 25.4). */
export const botPagePath = (botId: string): string => `/bots-library/${botId}`

/** The colours of a cover that is no image, in both themes; the list is fixed, so that no style takes a colour from a user's text. */
const COVER_CLASS: Readonly<Record<CoverColor, string>> = {
  [COVER_COLOR.Slate]: 'bg-slate-200 dark:bg-slate-800',
  [COVER_COLOR.Red]: 'bg-red-200 dark:bg-red-900',
  [COVER_COLOR.Orange]: 'bg-orange-200 dark:bg-orange-900',
  [COVER_COLOR.Amber]: 'bg-amber-200 dark:bg-amber-900',
  [COVER_COLOR.Green]: 'bg-green-200 dark:bg-green-900',
  [COVER_COLOR.Teal]: 'bg-teal-200 dark:bg-teal-900',
  [COVER_COLOR.Blue]: 'bg-blue-200 dark:bg-blue-900',
  [COVER_COLOR.Indigo]: 'bg-indigo-200 dark:bg-indigo-900',
  [COVER_COLOR.Violet]: 'bg-violet-200 dark:bg-violet-900',
  [COVER_COLOR.Pink]: 'bg-pink-200 dark:bg-pink-900'
}

const initialOf = (name: string): string => Array.from(name.trim())[0]?.toUpperCase() ?? '?'

/** A day as the visitor's language writes it: the API gives the day in UTC, so that no time zone moves it. */
const dayAsDate = (day: string): Date => new Date(`${day}T00:00:00Z`)

/**
 * A bot of the bots library as a card (task 25.3): its image over its cover, its name as a link to its page, the mark when it is promoted, its tags,
 * the beginning of its description, the day of its last run and its likes. The card is the one of the library's page, of the preview in the cabinet
 * (25.2) and of the landing page (25.8): it takes the card of the list's contract and reads nothing else.
 */
export function BotCard({
  bot,
  className,
  likeAction
}: {
  bot: PublicBotCard
  className?: string
  /** The thumb of the card (task 25.5), which takes the place of the count of likes; none shows the count alone, as on the landing page. */
  likeAction?: ReactNode
}): JSX.Element {
  const t = useTranslations('BotCard')
  const format = useFormatter()
  const cover = bot.coverColor === null ? 'bg-muted' : COVER_CLASS[bot.coverColor]
  const initial = (
    <span aria-hidden="true" className="flex size-full items-center justify-center text-xl font-semibold">
      {initialOf(bot.name)}
    </span>
  )
  return (
    <article
      data-testid="bot-card"
      className={cn(
        'relative flex h-full min-w-0 flex-col overflow-hidden rounded-lg border bg-card text-card-foreground',
        className
      )}
    >
      <div className={cn('relative h-24 shrink-0', cover)}>
        {bot.coverImage !== null && (
          <CardImage src={bot.coverImage} className="size-full object-cover" fallback={null} />
        )}
        {bot.promoted && (
          <span
            data-testid="bot-card-promoted"
            className="absolute top-2 right-2 rounded-full bg-background px-2 py-0.5 text-xs font-medium shadow-sm"
          >
            {t('promoted')}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 pb-4">
        <div className="relative z-10 -mt-7 flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 border-background bg-accent text-accent-foreground">
          {bot.image === null ? (
            initial
          ) : (
            <CardImage src={bot.image} className="size-full object-cover" fallback={initial} />
          )}
        </div>
        <h3 className="text-lg leading-snug font-semibold [overflow-wrap:anywhere]">
          {/* The whole card is the link's target, so that a finger finds it */}
          <Link href={botPagePath(bot.id)} className="underline-offset-4 after:absolute after:inset-0 hover:underline">
            {bot.name}
          </Link>
        </h3>
        {bot.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {bot.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground [overflow-wrap:anywhere]"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
        {bot.description !== '' && (
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{bot.description}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1 text-sm text-muted-foreground">
          <span data-testid="bot-card-language" lang={bot.language}>
            {LOCALE_NAMES[bot.language]}
          </span>
          {likeAction ?? (
            <span className="flex items-center gap-1.5" data-testid="bot-card-likes">
              <ThumbsUpIcon aria-hidden="true" className="size-4" />
              {t('likes', { count: bot.likes })}
            </span>
          )}
          <span className="w-full" data-testid="bot-card-last-run">
            {bot.lastRunDay === null ? (
              t('neverRun')
            ) : (
              <time dateTime={bot.lastRunDay}>
                {t('lastRun', {
                  date: format.dateTime(dayAsDate(bot.lastRunDay), { dateStyle: 'medium', timeZone: 'UTC' })
                })}
              </time>
            )}
          </span>
        </div>
      </div>
    </article>
  )
}
