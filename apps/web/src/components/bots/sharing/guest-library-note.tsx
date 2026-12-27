import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** On the page of the bots library of a bot that is another user's: its public page and the switch that shows it to everyone are the owner's (task 22.4). */
export function GuestLibraryNote(): JSX.Element {
  const t = useTranslations('Sharing.guest')
  return (
    <SettingsCard title={t('libraryTitle')}>
      <p className="text-sm" data-testid="library-owner-only">
        {t('libraryOwnerOnly')}
      </p>
    </SettingsCard>
  )
}
