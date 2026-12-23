'use client'

import { unsubscribeSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { PendingLabel } from '@/components/account/pending-label'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { NOTIFICATION_SETTINGS_PATH } from '@/lib/session/areas'
import { AccountCard } from './account-card'

/** The page that a link of an email leads to: it asks before it stops the emails of a group, and says what it stopped. */
export function UnsubscribeCard({ token }: { token: string | null }): JSX.Element {
  const t = useTranslations('Unsubscribe')
  const groups = useTranslations('NotificationSettings.groups')
  const [api] = useState(() => createApiClient())
  const [group, setGroup] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  const form = useApiForm({
    schema: unsubscribeSchema,
    send: (body) => api.POST('/notifications/unsubscribe', { body }),
    onSuccess: (_body, answer) => {
      setGroup(answer.group)
    },
    onRefused: () => {
      setRefused(true)
      return true
    }
  })
  const settings = (
    <Link href={NOTIFICATION_SETTINGS_PATH} className="tap-line text-sm underline underline-offset-4">
      {t('settings')}
    </Link>
  )

  if (token === null || refused)
    return (
      <AccountCard title={t('title')} footer={settings}>
        <p role="alert">{t('refused')}</p>
      </AccountCard>
    )
  if (group !== null)
    return (
      <AccountCard title={t('doneTitle')} footer={settings}>
        <p role="status">{t('done', { group: groups(group as never) })}</p>
      </AccountCard>
    )
  return (
    <AccountCard title={t('title')} lead={t('lead')} footer={settings}>
      <Button
        disabled={form.pending}
        onClick={() => {
          void form.run({ token })
        }}
      >
        <PendingLabel pending={form.pending} label={t('stop')} pendingLabel={t('stopping')} />
      </Button>
    </AccountCard>
  )
}
