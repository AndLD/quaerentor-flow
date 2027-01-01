import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { BILLING_SETTINGS_PATH } from '@/lib/session/areas'
import { SettingsCard } from './settings-card'

/** The way to the plan and the payments: the plan, the next payment, its change and its cancellation. */
export function BillingCard(): JSX.Element {
  const t = useTranslations('Settings.billing')
  return (
    <SettingsCard id="billing" title={t('title')} lead={t('lead')}>
      <Link href={BILLING_SETTINGS_PATH} className="tap-line w-fit text-sm font-medium underline underline-offset-4">
        {t('link')}
      </Link>
    </SettingsCard>
  )
}
