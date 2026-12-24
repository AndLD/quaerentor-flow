import type { BotList as Bots } from '@quaerentor/contracts'
import { type Limit, UNLIMITED } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { BotFacts } from './bot-facts'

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
            <li key={bot.id} className="grid min-w-0 gap-3 rounded-md border p-4 wrap-anywhere">
              <Link href={`/app/bots/${bot.id}`} data-selectable className="text-lg font-medium">
                {bot.name}
              </Link>
              {bot.unreadable === true ? (
                <p role="status" className="text-sm">
                  {t('unreadable.inList')}
                </p>
              ) : (
                <BotFacts bot={bot} timeZone={timeZone} />
              )}
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  )
}
