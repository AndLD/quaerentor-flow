import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'

/** In place of the changes of the email and the password, for an account made with Google: both need a password, which the card above adds. */
export function PasswordlessCard({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Security')
  return (
    <SettingsCard title={t('passwordless.title')}>
      {email !== null && (
        <p data-selectable className="text-sm break-words">
          {t('email.current', { email })}
        </p>
      )}
      <p className="text-sm">{t('passwordless.text')}</p>
    </SettingsCard>
  )
}
