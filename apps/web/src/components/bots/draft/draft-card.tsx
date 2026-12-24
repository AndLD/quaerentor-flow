import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { TrySettingsCard } from './try-settings-card'

/** On a bot's page, where it has a draft (task 21.15): the way to what differs, and which settings the tests take. */
export function DraftCard({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Bots.draft')
  return (
    <SettingsCard title={t('cardTitle')} lead={t('cardLead')}>
      <Link
        href={`/app/bots/${botId}/draft`}
        className="tap-line w-fit font-medium underline-offset-4 hover:underline"
        data-testid="open-draft"
      >
        {t('toChanges')}
      </Link>
      <TrySettingsCard botId={botId} />
    </SettingsCard>
  )
}

/** On the channels page, where the bot has a draft: its test posts take the draft, which this says and lets the user change. */
export function DraftChannelsNote({ botId }: { botId: string }): JSX.Element {
  const t = useTranslations('Bots.draft')
  return (
    <SettingsCard title={t('cardTitle')}>
      <TrySettingsCard botId={botId} />
    </SettingsCard>
  )
}
