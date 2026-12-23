import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { KEYS_PATH } from '@/lib/session/areas'

/** The way from the cabinet to the user's own keys, which their bots' runs need. */
export function KeysCard(): JSX.Element {
  const t = useTranslations('Cabinet.keys')
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <Link href={KEYS_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
        {t('open')}
      </Link>
    </SettingsCard>
  )
}
