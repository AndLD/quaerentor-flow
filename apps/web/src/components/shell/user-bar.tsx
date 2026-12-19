'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { NETWORK_FAILURE } from '@/lib/forms/failure'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'
import { useSignOut } from '@/lib/session/use-sign-out'

/** Who is signed in, and the way out, on the pages that have no header's menu: the waiting and the deletion of an account. */
export function UserBar({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Common')
  const errors = useTranslations('Errors')
  const { signOut, leaving, failed } = useSignOut('/sign-in')

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" aria-label={t('account')} role="group">
      {/* A narrow screen has no room for it beside the button */}
      {email !== null && (
        <span data-selectable className="hidden truncate text-sm text-muted-foreground sm:inline">
          {email}
        </span>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={leaving}
        onClick={() => {
          void signOut()
        }}
      >
        {t('signOut')}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {errors(FAILURE_TEXT[NETWORK_FAILURE])}
        </p>
      )}
    </div>
  )
}
