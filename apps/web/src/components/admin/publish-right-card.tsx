'use client'

import {
  libraryReasonSchema,
  LONGEST_LIBRARY_REASON,
  type AdminUserDetail,
  type PublishRight
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { ReasonAction } from '@/components/admin/reason-action'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/**
 * The user's right to publish bots to the bots library (task 25.7). Taken away with a reason, it hides all the user's public bots at once and
 * refuses the switch of their cabinet; given back, their bots return. The user is told of both. An admin who may manage it changes the right;
 * the others read it.
 */
export function PublishRightCard({
  detail,
  canManage,
  onChanged
}: {
  detail: AdminUserDetail
  canManage: boolean
  onChanged: (right: PublishRight) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.publishRight')
  const [api] = useState(() => createApiClient())
  const { user, publishRight: right } = detail
  const path = { params: { path: { userId: user.id } } }
  const name = user.email ?? user.id
  const take = useApiForm({
    schema: libraryReasonSchema,
    send: (body) => api.PUT('/admin/users/{userId}/publish-right', { ...path, body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  const give = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/users/{userId}/publish-right', path),
    onSuccess: (_body, changed) => {
      onChanged(changed)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <p className="text-sm" data-selectable>
        {right.mayPublish ? t('may') : t('mayNot')}
        {' · '}
        {t('published', { count: right.publishedBots })}
      </p>
      {right.reason !== null && (
        <p data-selectable className="text-sm [overflow-wrap:anywhere]">
          {t('reason', { reason: right.reason })}
        </p>
      )}
      {canManage &&
        (right.mayPublish ? (
          <ReasonAction
            name="publish-right-reason"
            label={t('take')}
            question={t('confirmTake', { name })}
            fieldLabel={t('reasonLabel')}
            hint={t('reasonHint')}
            confirmLabel={t('takeNow')}
            longest={LONGEST_LIBRARY_REASON}
            pending={take.pending}
            failure={take.failure}
            onConfirm={(reason) => {
              void take.run({ reason })
            }}
          />
        ) : (
          <ConfirmedAction
            label={t('give')}
            question={t('confirmGive', { name })}
            confirmLabel={t('giveNow')}
            pending={give.pending}
            failure={give.failure}
            onConfirm={() => {
              void give.run({})
            }}
          />
        ))}
    </SettingsCard>
  )
}
