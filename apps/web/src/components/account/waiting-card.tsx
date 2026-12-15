import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { UserBar } from '@/components/shell/user-bar'
import { AccountCard } from './account-card'

/** What a person on the waiting list sees: that they wait, that an admin lets them in, and the way out. */
export function WaitingCard({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Waiting')
  return (
    <AccountCard title={t('title')} lead={t('lead')} footer={<UserBar email={email} />}>
      <p className="text-sm">{t('next')}</p>
    </AccountCard>
  )
}
