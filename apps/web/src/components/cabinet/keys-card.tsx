import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { KEYS_PATH } from '@/lib/session/areas'

/** The way from the cabinet to the user's own keys, which their bots' runs need; a user on the service's keys is told they need none (13.21). */
export function KeysCard({ onServiceKeys = false }: { onServiceKeys?: boolean }): JSX.Element {
  const t = useTranslations('Cabinet.keys')
  return (
    <SettingsCard title={t('title')} lead={t(onServiceKeys ? 'leadService' : 'lead')}>
      <Link href={KEYS_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
        {t('open')}
      </Link>
    </SettingsCard>
  )
}
