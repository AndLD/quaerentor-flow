import { BOT_STATE, type Bot, type BotList, type Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { useZonedTime } from '@/lib/time/use-zoned-time'

type Summary = BotList['bots'][number]

/** What a bot's state is told by: its state, who paused it, its next run and, when a run is given, its last result. */
export function BotFacts({
  bot,
  timeZone,
  lastRun
}: {
  bot: Bot | Summary
  timeZone: string
  /** The newest run of the bot: none yet (null), or not asked for (left out). */
  lastRun?: Run | null
}): JSX.Element {
  const t = useTranslations('Bots')
  const { time: when } = useZonedTime(timeZone)
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1">
        <dt className="text-sm text-muted-foreground">{t('stateLabel')}</dt>
        <dd>
          <span>{t(`state.${bot.state}`)}</span>
          {bot.pauseReason !== undefined && <span className="block text-sm">{t(`pausedBy.${bot.pauseReason}`)}</span>}
        </dd>
      </div>
      <div className="grid gap-1">
        <dt className="text-sm text-muted-foreground">{t('nextRun')}</dt>
        <dd>
          {bot.nextRunAt === undefined
            ? t(bot.state === BOT_STATE.Paused ? 'noNextRun' : 'noNextRunNoLive')
            : when(bot.nextRunAt)}
        </dd>
      </div>
      {lastRun !== undefined && (
        <div className="grid gap-1">
          <dt className="text-sm text-muted-foreground">{t('lastRun')}</dt>
          <dd>
            {lastRun === null ? (
              t('noRuns')
            ) : (
              <>
                {t(`runState.${lastRun.state}`)}
                <span className="block text-sm text-muted-foreground">{when(lastRun.updatedAt)}</span>
              </>
            )}
          </dd>
        </div>
      )}
    </dl>
  )
}
