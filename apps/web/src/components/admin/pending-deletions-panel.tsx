'use client'

import type { PendingDeletion } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/** The deletions of accounts that wait for their time, each to be erased now or cancelled (task 13.11). */
export function PendingDeletionsPanel({
  first,
  timeZone
}: {
  first: readonly PendingDeletion[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminDeletions')
  const [waiting, setWaiting] = useState(first)
  if (waiting.length === 0) return <p className="text-sm text-muted-foreground">{t('none')}</p>
  return (
    <ul className="grid gap-4">
      {waiting.map((deletion) => (
        <DeletionItem
          key={deletion.userId}
          deletion={deletion}
          timeZone={timeZone}
          onGone={() => {
            setWaiting((current) => current.filter(({ userId }) => userId !== deletion.userId))
          }}
        />
      ))}
    </ul>
  )
}

function DeletionItem({
  deletion,
  timeZone,
  onGone
}: {
  deletion: PendingDeletion
  timeZone: string
  onGone: () => void
}): JSX.Element {
  const t = useTranslations('AdminDeletions')
  const zoned = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const { userId } = deletion
  const name = deletion.email ?? deletion.name ?? userId
  const path = { params: { path: { userId } } }
  const erase = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/admin/deletions/{userId}/erase', path),
    onSuccess: onGone
  })
  const cancel = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/admin/deletions/{userId}', path),
    onSuccess: onGone
  })
  return (
    <li className="grid gap-3 rounded-lg border p-4">
      <div className="grid gap-1">
        <span data-selectable className="font-medium break-words">
          {name}
        </span>
        {deletion.email !== null && deletion.name !== null && (
          <span data-selectable className="text-sm break-words text-muted-foreground">
            {deletion.name}
          </span>
        )}
        <span className="text-sm text-muted-foreground">{t('asked', { time: zoned.time(deletion.requestedAt) })}</span>
        <span className="text-sm">{t('erasedAt', { time: zoned.time(deletion.eraseAt) })}</span>
      </div>
      {deletion.admin && (
        <p role="note" className="text-sm">
          {t('adminNote')}
        </p>
      )}
      <div className="grid gap-3">
        <ConfirmedAction
          label={t('cancel')}
          question={t('confirmCancel', { name })}
          confirmLabel={t('cancelNow')}
          pending={cancel.pending}
          failure={cancel.failure}
          onConfirm={() => {
            void cancel.run({})
          }}
        />
        {!deletion.admin && (
          <ConfirmedAction
            label={t('erase')}
            question={t('confirmErase', { name })}
            confirmLabel={t('eraseNow')}
            pending={erase.pending}
            failure={erase.failure}
            destructive
            onConfirm={() => {
              void erase.run({})
            }}
          />
        )}
      </div>
    </li>
  )
}
