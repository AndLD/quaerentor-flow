import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/**
 * Tells a user whose bots an admin put on the service's keys that they work on them and need none of their own (task 13.21): on the account's
 * page and on a bot's. The keys they saved stay and are not used.
 */
export function ServiceKeysNotice(): JSX.Element {
  const t = useTranslations('Keys.serviceKeys')
  return (
    <SettingsCard title={t('title')}>
      <p className="text-sm">{t('lead')}</p>
      <p className="text-sm text-muted-foreground">{t('saved')}</p>
    </SettingsCard>
  )
}
