import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { SECURITY_PATH } from '@/lib/session/areas'
import { SettingsCard } from './settings-card'

/** In place of the changes of the email and the password, for an account made with Google: both need a password, which the security page adds. */
export function PasswordlessCard({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Settings')
  return (
    <SettingsCard title={t('passwordless.title')}>
      {email !== null && <p className="text-sm break-words">{t('email.current', { email })}</p>}
      <p className="text-sm">{t('passwordless.text')}</p>
      <Button asChild variant="outline" className="w-fit">
        <Link href={SECURITY_PATH}>{t('passwordless.link')}</Link>
      </Button>
    </SettingsCard>
  )
}
