import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { AccountCard } from './account-card'

/** The sign-up page while the admins have closed the sign-up: no form, and the way to sign in for those who have an account. */
export function SignUpClosed(): JSX.Element {
  const t = useTranslations('SignUp')
  return (
    <AccountCard
      title={t('closedTitle')}
      footer={
        <p>
          {t('hasAccount')}{' '}
          <Link href="/sign-in" className="underline">
            {t('signIn')}
          </Link>
        </p>
      }
    >
      <p className="text-sm">{t('closed')}</p>
    </AccountCard>
  )
}
