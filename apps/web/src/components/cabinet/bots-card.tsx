import type { BotList, Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { BotListItem } from '@/components/bots/bot-list-item'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { BOTS_PATH } from '@/lib/session/areas'

/** The newest bots of the user and what they do: a short list, with the way to all of them, or to the making of the first one (I-184). */
export function BotsCard({
  bots,
  total,
  lastRuns,
  timeZone
}: {
  /** The bots to list, the newest first. */
  bots: BotList['bots']
  /** How many bots the user has in all. */
  total: number
  /** The newest run of each listed bot that was asked for, by the bot's id; none for a bot that has no run. */
  lastRuns: ReadonlyMap<string, Run | null>
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Cabinet.botsCard')
  return (
    <SettingsCard title={t('title')}>
      {bots.length === 0 ? (
        <p>{t('none')}</p>
      ) : (
        <ul className="grid gap-4">
          {bots.map((bot) => (
            <BotListItem key={bot.id} bot={bot} timeZone={timeZone} lastRun={lastRuns.get(bot.id)} />
          ))}
        </ul>
      )}
      <Link href={BOTS_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
        {bots.length === 0 ? t('make') : t('all', { total })}
      </Link>
    </SettingsCard>
  )
}
