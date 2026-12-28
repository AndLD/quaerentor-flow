import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** On the page of the keys of a bot that is another user's: the keys are the owner's, and the runs a guest starts use them (task 22.4). */
export function GuestKeysNote(): JSX.Element {
  const t = useTranslations('Sharing.guest')
  return (
    <SettingsCard title={t('keysTitle')}>
      <p className="text-sm" data-testid="keys-owner-only-page">
        {t('keysOwnerOnly')}
      </p>
    </SettingsCard>
  )
}
