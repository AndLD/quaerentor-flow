import type { BotList as Bots } from '@quaerentor/contracts'
import { type Limit, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { BotListItem } from './bot-list-item'

/** The user's bots, each with its state and its next run, and a link to its page. */
export function BotList({
  bots,
  used,
  limit,
  timeZone
}: {
  bots: Bots['bots']
  used: number
  limit: Limit
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <SettingsCard
      title={t('yourBots')}
      lead={limit === UNLIMITED ? t('usedUnlimited', { used }) : t('used', { used, limit })}
    >
      {bots.length === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <ul className="grid gap-4">
          {bots.map((bot) => (
            <BotListItem key={bot.id} bot={bot} timeZone={timeZone} />
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
