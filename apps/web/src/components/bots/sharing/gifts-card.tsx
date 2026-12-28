import { type Bot, type BotGift, type BotGiftKind } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** What a guest gave to the bot and who: a channel's token, a key, a secret of a data request. Never a value or a hint of one (task I-233). */
export function GiftsCard({
  gifts,
  bot,
  kinds
}: {
  gifts: readonly BotGift[]
  bot: Bot
  kinds: readonly BotGiftKind[]
}): JSX.Element | null {
  const t = useTranslations('Sharing.gifts')
  const format = useFormatter()
  const shown = gifts.filter(({ kind }) => kinds.includes(kind))
  if (shown.length === 0) return null
  const nameOf = (gift: BotGift): string =>
    gift.kind === 'channel_token'
      ? (bot.configuration.destinations.find(({ id }) => id === gift.ref)?.channel ?? gift.ref)
      : gift.ref
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ul className="grid gap-2 text-sm" data-testid="gifts">
        {shown.map((gift) => (
          <li key={`${gift.kind}/${gift.ref}`} className="grid gap-0.5 wrap-anywhere">
            <span data-selectable className="font-medium">
              {t(`kind.${gift.kind}`, { name: nameOf(gift) })}
            </span>
            <span className="text-muted-foreground">
              {t('by', {
                who: gift.by ?? t('former'),
                date: format.dateTime(new Date(gift.at), { dateStyle: 'medium' })
              })}
            </span>
          </li>
        ))}
      </ul>
    </SettingsCard>
  )
}
