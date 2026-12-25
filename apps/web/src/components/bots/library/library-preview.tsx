import { type BotProfile, type PublicBot, publicBotCardOf, type PublicRun } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { botPagePath, BotCard } from '@/components/bots-library/bot-card'
import { PublicBotView } from '@/components/bots-library/public-bot-view'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'

/**
 * The preview of a bot's place in the bots library (task 25.5): its card in the list and its page, made by the same components as the library's own
 * from the same public view, so that the owner reads before and after publishing what everyone reads. It is out of reach of a press or a key (`inert`):
 * its card is a link to a page that is not found while the bot is not public, and the thumb and the copy button are for others. The link to the
 * library comes only while the bot is public.
 */
export function LibraryPreview({
  bot,
  runs,
  historyHidden = false,
  profile
}: {
  bot: PublicBot
  runs: readonly PublicRun[]
  historyHidden?: boolean
  profile: Pick<BotProfile, 'public'>
}): JSX.Element {
  const t = useTranslations('Bots.library.preview')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {profile.public ? (
        <Link href={botPagePath(bot.id)} className="w-fit text-sm font-medium underline underline-offset-4">
          {t('link')}
        </Link>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {t('notSeen')}
        </p>
      )}
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">{t('card')}</h3>
        <div inert className="max-w-sm" data-testid="preview-card">
          <BotCard bot={publicBotCardOf(bot)} />
        </div>
      </div>
      <details className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3" data-testid="preview-page">
        <summary className="w-fit cursor-pointer text-sm font-medium">{t('page')}</summary>
        <div inert className="min-w-0 pt-3">
          <PublicBotView bot={bot} runs={runs} historyHidden={historyHidden} titleAs="h3" />
        </div>
      </details>
    </SettingsCard>
  )
}
