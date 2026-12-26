'use client'

import { REVIEW_BASIS, type ReviewDecision } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { SettingsCard } from '@/components/settings/settings-card'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { UserTagChips } from './user-tag-chip'

/**
 * Which value of the review before the bots library holds for this user now, and by which rule (task 25.10): read from their plan and their tags
 * as the rules stand. It is what a bot they publish next is asked; a bot that waits or is public already keeps what it was asked.
 */
export function UserLibraryReviewCard({ userId }: { userId: string }): JSX.Element {
  const t = useTranslations('AdminUsers.libraryReview')
  const [api] = useState(() => createApiClient())
  const [decision, setDecision] = useState<ReviewDecision | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let current = true
    api.GET('/admin/users/{userId}/bots-library-review', { params: { path: { userId } } }).then(
      ({ data }) => {
        if (!current) return
        if (data === undefined) setUnavailable(true)
        else setDecision(data)
      },
      () => {
        if (current) setUnavailable(true)
      }
    )
    return () => {
      current = false
    }
  }, [api, userId])
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      {decision === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t(unavailable ? 'unavailable' : 'loading')}
        </p>
      ) : (
        <div className="grid gap-2 text-sm" data-testid="user-library-review">
          <p role="status" className="font-medium">
            {decision.review ? t('on') : t('off')}
          </p>
          <p role="status" className="font-medium">
            {decision.reviewUpdates ? t('updatesOn') : t('updatesOff')}
          </p>
          <p data-selectable className="[overflow-wrap:anywhere]">
            {decision.basis === REVIEW_BASIS.Tags && decision.rule !== null ? (
              <>{t('byRule', { tags: decision.rule.tags.map(({ title }) => title).join(', ') })}</>
            ) : decision.basis === REVIEW_BASIS.Paid ? (
              t('byPaid')
            ) : (
              t('byUnpaid')
            )}
          </p>
          <p className="text-muted-foreground">{t(decision.paidPlan ? 'paidPlan' : 'freePlan')}</p>
          {decision.tags.length > 0 && <UserTagChips tags={decision.tags} />}
          <Link href="/admin/bots-library" className="w-fit font-medium underline underline-offset-4">
            {t('settings')}
          </Link>
        </div>
      )}
    </SettingsCard>
  )
}
