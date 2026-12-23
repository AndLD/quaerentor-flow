'use client'

import { type AdminUserDetail } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { ConfirmedAction } from '@/components/admin/confirmed-action'
import { SettingsCard } from '@/components/settings/settings-card'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

/** What an admin does to a user's sign-in (task 13.11): signing them out everywhere, and the reset of their multi-factor sign-in. */
export function UserSecurityCard({ user }: { user: AdminUserDetail['user'] }): JSX.Element {
  const t = useTranslations('AdminUsers.security')
  const [api] = useState(() => createApiClient())
  const [signedOut, setSignedOut] = useState(false)
  const [reset, setReset] = useState(false)
  const path = { params: { path: { userId: user.id } } }
  const name = user.email ?? user.id
  const signOut = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/admin/users/{userId}/sign-out', path),
    onSuccess: () => {
      setSignedOut(true)
    }
  })
  const resetAuthenticator = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/admin/users/{userId}/reset-authenticator', path),
    onSuccess: () => {
      setReset(true)
    }
  })
  return (
    <SettingsCard title={t('title')} lead={t('lead')}>
      <ConfirmedAction
        label={t('signOut')}
        question={t('confirmSignOut', { name })}
        confirmLabel={t('signOutNow')}
        pending={signOut.pending}
        failure={signOut.failure}
        {...(signedOut && { done: t('signedOut') })}
        onConfirm={() => {
          void signOut.run({})
        }}
      />
      {user.admin ? (
        <p role="note" className="text-sm">
          {t('adminNote')}
        </p>
      ) : (
        <ConfirmedAction
          label={t('reset')}
          question={t('confirmReset', { name })}
          confirmLabel={t('resetNow')}
          pending={resetAuthenticator.pending}
          failure={resetAuthenticator.failure}
          destructive
          {...(reset && { done: t('resetDone') })}
          onConfirm={() => {
            void resetAuthenticator.run({})
          }}
        />
      )}
    </SettingsCard>
  )
}
