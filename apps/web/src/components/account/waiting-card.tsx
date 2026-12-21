import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SamplePost } from '@/components/bots/test/sample-post'
import { UserBar } from '@/components/shell/user-bar'
import { TOPIC_EXAMPLES } from '@/lib/guide/steps'
import { AccountCard } from './account-card'

/** What a person on the waiting list sees: that they wait, that an admin lets them in, sample posts in place of a test run, and the way out. */
export function WaitingCard({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Waiting')
  return (
    <AccountCard title={t('title')} lead={t('lead')} footer={<UserBar email={email} />}>
      <p className="text-sm">{t('next')}</p>
      <SamplePost example={TOPIC_EXAMPLES[0]} />
      <SamplePost example={TOPIC_EXAMPLES[1]} />
    </AccountCard>
  )
}
