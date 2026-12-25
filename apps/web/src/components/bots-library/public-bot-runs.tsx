import type { PublicRun } from '@quaerentor/contracts'
import { useLocale, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { PostMessage } from '@/components/bots/post/post-messages'
import { localeOf } from '@/i18n/locales'
import { dayText } from '@/lib/bots-library/day'

/** The last runs of a public bot that published a post, each folded until it is opened: its day, what it found, and the post a channel got. */
export function PublicBotRuns({
  runs,
  hidden = false
}: {
  runs: readonly PublicRun[]
  /** The author does not show the history of runs (I-199). */
  hidden?: boolean
}): JSX.Element {
  const t = useTranslations('PublicBot.runs')
  const locale = localeOf(useLocale())
  return (
    <section aria-labelledby="public-bot-runs" className="grid gap-3" data-testid="public-bot-runs">
      <div className="grid gap-1">
        <h2 id="public-bot-runs" className="text-xl font-semibold">
          {t('title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>
      {hidden ? (
        <p className="text-sm text-muted-foreground" data-testid="public-bot-runs-hidden">
          {t('hidden')}
        </p>
      ) : runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid gap-2">
          {runs.map((run, index) => (
            <li key={`${run.day}-${String(index)}`}>
              <details className="rounded-lg border" data-testid="public-bot-run">
                <summary className="tap-line cursor-pointer px-4 py-3 text-sm font-medium break-words">
                  {t('summary', { day: dayText(run.day, locale), found: run.found, taken: run.taken })}
                  {run.earlier && (
                    <span
                      className="ms-2 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground"
                      data-testid="public-bot-run-earlier"
                    >
                      {t('earlier')}
                    </span>
                  )}
                </summary>
                <div className="grid gap-2 border-t p-4">
                  <p className="text-sm text-muted-foreground">{t('post')}</p>
                  {run.post.map((message, position) => (
                    <PostMessage key={position} kind="text" body={message} />
                  ))}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
