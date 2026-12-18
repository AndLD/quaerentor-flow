'use client'

import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { NETWORK_FAILURE } from '@/lib/forms/failure'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'

/** Who is signed in, and the way out, on the pages that have no header's menu: the waiting and the deletion of an account. */
export function UserBar({ email }: { email: string | null }): JSX.Element {
  const t = useTranslations('Common')
  const errors = useTranslations('Errors')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [leaving, setLeaving] = useState(false)
  const [failed, setFailed] = useState(false)

  async function signOut(): Promise<void> {
    setLeaving(true)
    setFailed(false)
    const outcome = await api.DELETE('/session').catch(() => null)
    if (outcome?.data === undefined) {
      // The session is not over: saying so is better than showing the sign-in page of a person who is still signed in
      setFailed(true)
      setLeaving(false)
      return
    }
    router.replace('/sign-in')
    router.refresh()
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" aria-label={t('account')} role="group">
      {/* A narrow screen has no room for it beside the button */}
      {email !== null && <span className="hidden truncate text-sm text-muted-foreground sm:inline">{email}</span>}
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
