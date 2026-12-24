'use client'

import type { AdminUserDetail, UserTag, UserTagWithUsers } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { UserTagChips, UserTagToggle } from './user-tag-chip'

const NOTHING = z.object({})

/** One tag of the service as a switch of this user's page: pressed when the user holds it, each press putting it on or taking it off at once. */
function Holding({
  userId,
  tag,
  held,
  onChanged
}: {
  userId: string
  tag: UserTag
  held: boolean
  onChanged: (tags: UserTag[]) => void
}): JSX.Element {
  const t = useTranslations('AdminUsers.tags')
  const [api] = useState(() => createApiClient())
  const params = { params: { path: { userId, tagId: tag.id } } }
  const change = useApiForm({
    schema: NOTHING,
    send: () =>
      held
        ? api.DELETE('/admin/users/{userId}/tags/{tagId}', params)
        : api.PUT('/admin/users/{userId}/tags/{tagId}', params),
    onSuccess: (_body, { tags }) => {
      onChanged(tags)
    }
  })
  return (
    <div className="grid gap-1">
      <UserTagToggle
        tag={tag}
        pressed={held}
        disabled={change.pending}
        label={t(held ? 'takeOf' : 'putOf', { title: tag.title })}
        onToggle={() => {
          void change.run({})
        }}
      />
      <FormFailure failure={change.failure} />
    </div>
  )
}

/**
 * The tags the admins put on this user (task 13.20). An admin who may edit users puts one on or takes it off; the others read them. The user does
 * not see them in the cabinet.
 */
export function UserTagsCard({
  detail,
  canManage,
  onChanged
}: {
  detail: AdminUserDetail
  canManage: boolean
  onChanged: (tags: UserTag[]) => void
}): JSX.Element | null {
  const t = useTranslations('AdminUsers.tags')
  const [api] = useState(() => createApiClient())
  const [all, setAll] = useState<readonly UserTagWithUsers[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const { user } = detail
  useEffect(() => {
    if (!canManage) return
    let current = true
    api.GET('/admin/user-tags').then(
      ({ data }) => {
        if (current && data !== undefined) setAll(data.tags)
      },
      () => {
        if (current) setUnavailable(true)
      }
    )
    return () => {
      current = false
    }
  }, [api, canManage])
  if (!canManage && user.tags.length === 0) return null
  return (
    <SettingsCard title={t('userTitle')} lead={t(canManage ? 'userLead' : 'userLeadRead')}>
      {!canManage && <UserTagChips tags={user.tags} />}
      {canManage && all !== null && all.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('noneToPut')}</p>
      )}
      {canManage && all !== null && all.length > 0 && (
        <div role="group" aria-label={t('userList')} className="flex flex-wrap gap-2">
          {all.map((tag) => (
            <Holding
              key={tag.id}
              userId={user.id}
              tag={tag}
              held={user.tags.some(({ id }) => id === tag.id)}
              onChanged={onChanged}
            />
          ))}
        </div>
      )}
      {canManage && unavailable && <p className="text-sm text-muted-foreground">{t('unavailable')}</p>}
    </SettingsCard>
  )
}
