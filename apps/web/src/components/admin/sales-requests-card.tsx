'use client'

import type { SalesRequest } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { useZonedTime } from '@/lib/time/use-zoned-time'

/**
 * The requests that came through the form of the card "Contact sales" (task 17.10), the oldest first. What a visitor wrote is outside text: it is shown as
 * text and never as markup, and an admin deletes a request once it is answered, so that no name, email or message is kept longer than needed.
 */
export function SalesRequestsCard({
  initial,
  timeZone
}: {
  initial: readonly SalesRequest[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('AdminPlans.requests')
  const { time } = useZonedTime(timeZone)
  const [api] = useState(() => createApiClient())
  const [requests, setRequests] = useState(initial)
  const [deleting, setDeleting] = useState<string | null>(null)
  const remove = useApiForm({
    schema: z.object({ id: z.uuid() }),
    send: ({ id }) => api.DELETE('/admin/sales-requests/{requestId}', { params: { path: { requestId: id } } }),
    onSuccess: (_body, answer) => {
      setRequests(answer.requests)
    }
  })
  return (
    <SettingsCard title={t('title')} id="sales-requests" lead={t('lead')}>
      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        <ul className="grid gap-4">
          {requests.map(({ id, name, email, message, createdAt }) => (
            <li key={id} className="grid gap-2 rounded-lg border p-4">
              <p data-selectable className="font-medium [overflow-wrap:anywhere]">
                {name}
                {' · '}
                <a href={`mailto:${encodeURIComponent(email)}`} className="underline underline-offset-4">
                  {email}
                </a>
              </p>
              <p data-selectable className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                {message}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <time dateTime={createdAt} className="text-sm text-muted-foreground">
                  {time(createdAt)}
                </time>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={remove.pending}
                  aria-label={t('deleteFor', { name })}
                  onClick={() => {
                    setDeleting(id)
                    void remove.run({ id })
                  }}
                >
                  {t('delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deleting !== null && <FormFailure failure={remove.failure} />}
    </SettingsCard>
  )
}
