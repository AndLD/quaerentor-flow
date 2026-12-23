import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { NOTIFICATION_SETTINGS_PATH } from '@/lib/session/areas'
import { SettingsCard } from './settings-card'

/** The way to the choice of what to be told, in the website and by email. */
export function NotificationsCard(): JSX.Element {
  const t = useTranslations('Settings.notifications')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <Link
        href={NOTIFICATION_SETTINGS_PATH}
        className="tap-line w-fit text-sm font-medium underline underline-offset-4"
      >
        {t('link')}
      </Link>
    </SettingsCard>
  )
}
