import { type RunDetail, RUN_STATE } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { type BotEditor, editorPath } from '@/lib/bots/bot-editors'
import { useZonedTime } from '@/lib/time/use-zoned-time'

interface EmptyPreviewProps {
  botId: string
  run: RunDetail['run']
  topics: RunDetail['topics']
  hasChannel: boolean
  timeZone: string
}

/** What the user may change when a preview found nothing worth a post: what it looks for, where, and how far back. */
const WIDEN: readonly BotEditor[] = ['search', 'sources', 'schedule']

/**
 * Why a preview shows no post, and what to change or when to try again (task 12.10): a preview looks at what a run started now would look at,
 * so right after a publication there is little for it to find. A run that found posts to write but wrote none had no channel to write for, or
 * the model's text was not in the bot's language.
 */
export function EmptyPreview({ botId, run, topics, hasChannel, timeZone }: EmptyPreviewProps): JSX.Element {
  const t = useTranslations('Runs.emptyPreview')
  const { time: when } = useZonedTime(timeZone)
  const link = 'tap-line w-fit font-medium underline underline-offset-4'

  if (run.state === RUN_STATE.Previewed) {
    return hasChannel ? (
      <p>{t('notWritten')}</p>
    ) : (
      <>
        <p>{t('noChannel')}</p>
        <Link href={editorPath(botId, 'channels')} className={link}>
          {t('addChannel')}
        </Link>
      </>
    )
  }

  const found = topics.reduce((sum, topic) => sum + topic.found, 0)
  return (
    <>
      {run.timeWindow !== undefined && (
        <p>{t('window', { from: when(run.timeWindow.from), to: when(run.timeWindow.to) })}</p>
      )}
      <p>{found === 0 ? t('nothingFound') : t('nothingKept', { found })}</p>
      <p>{t('retry')}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {WIDEN.map((editor) => (
          <li key={editor}>
            <Link href={editorPath(botId, editor)} className={link}>
              {t(`change.${editor}`)}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
