'use client'

import type { ActiveSession } from '@quaerentor/contracts'
import { useFormatter, useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { deviceNameOf } from '@/lib/security/device-name'
import { PendingLabel } from '@/components/account/pending-label'

const DATE_TIME = { dateStyle: 'medium', timeStyle: 'short' } as const

/** One session: its device and its times, and the way to end it from here. */
function SessionRow({
  session,
  timeZone,
  onEnded
}: {
  session: ActiveSession
  timeZone: string
  onEnded: () => void
}): JSX.Element {
  const t = useTranslations('Security.sessions')
  const working = useTranslations('Security')('working')
  const format = useFormatter()
  const [api] = useState(() => createApiClient())
  const form = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/account/sessions/{sessionId}', { params: { path: { sessionId: session.id } } }),
    onSuccess: onEnded
  })
  const when = (iso: string): string => format.dateTime(new Date(iso), { ...DATE_TIME, timeZone })
  const device = deviceNameOf(session.device) ?? t('unknownDevice')
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="grid gap-1 text-sm">
        <p className="font-medium">
          {device}
          {session.current && <span className="ml-2 font-normal text-success">{t('current')}</span>}
        </p>
        <p className="text-muted-foreground">{t('lastUsed', { when: when(session.lastUsedAt) })}</p>
        <p className="text-muted-foreground">{t('signedIn', { when: when(session.createdAt) })}</p>
        <FormFailure failure={form.failure} />
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={t('endOf', { device })}
        disabled={form.pending}
        onClick={() => {
          void form.run({})
        }}
      >
        <PendingLabel pending={form.pending} label={t('end')} pendingLabel={working} />
      </Button>
    </li>
  )
}

/** Where the account is signed in (task 12.17), the page's own session marked: each session is ended here, or every one at once. */
export function SessionsCard({
  sessions,
  timeZone
}: {
  sessions: readonly ActiveSession[]
  timeZone: string
}): JSX.Element {
  const t = useTranslations('Security')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const leave = (): void => {
    router.replace('/sign-in')
    router.refresh()
  }
  const everywhere = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/account/sessions'),
    onSuccess: leave
  })
  return (
    <SettingsCard title={t('sessions.title')} lead={t('sessions.lead')}>
      <ul className="grid gap-4">
        {sessions.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            timeZone={timeZone}
            onEnded={
              session.current
                ? leave
                : () => {
                    router.refresh()
                  }
            }
          />
        ))}
      </ul>
      <Button
        variant="outline"
        className="w-fit border-destructive text-destructive"
        disabled={everywhere.pending}
        onClick={() => {
          void everywhere.run({})
        }}
      >
        <PendingLabel pending={everywhere.pending} label={t('sessions.endAll')} pendingLabel={t('working')} />
      </Button>
      <FormFailure failure={everywhere.failure} />
    </SettingsCard>
  )
}
