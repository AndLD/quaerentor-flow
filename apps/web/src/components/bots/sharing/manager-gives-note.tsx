import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** To a manager, before they give a channel, a token or a key: what they give stays with the bot when their access ends, and the owner is told at once and sees who gave it (task I-233). */
export function ManagerGivesNote(): JSX.Element {
  const t = useTranslations('Sharing.manager')
  return (
    <SettingsCard title={t('givesTitle')}>
      <p className="text-sm" data-testid="manager-gives">
        {t('gives')}
      </p>
    </SettingsCard>
  )
}

/** To a manager on the page of the bots library: the bot is published under the owner's name, by the owner's rights, and the owner is told. */
export function ManagerPublishNote(): JSX.Element {
  const t = useTranslations('Sharing.manager')
  return (
    <SettingsCard title={t('publishTitle')}>
      <p className="text-sm" data-testid="manager-publish">
        {t('publish')}
      </p>
    </SettingsCard>
  )
}
