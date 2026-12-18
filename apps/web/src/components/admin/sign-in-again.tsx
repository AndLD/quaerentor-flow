'use client'

import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'
import { NETWORK_FAILURE } from '@/lib/forms/failure'
import { AREA_PATH } from '@/lib/session/areas'
import { useSignOut } from '@/lib/session/use-sign-out'

/** Ends the session and opens the sign-in page, which brings the person back to the admin area. */
export function SignInAgain(): JSX.Element {
  const t = useTranslations('Admin.closed')
  const errors = useTranslations('Errors')
  const { signOut, leaving, failed } = useSignOut({ pathname: '/sign-in', query: { next: AREA_PATH.Admin } })
  return (
    <>
      <Button
        disabled={leaving}
        onClick={() => {
          void signOut()
        }}
      >
        {t('signInAgain')}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {errors(FAILURE_TEXT[NETWORK_FAILURE])}
        </p>
      )}
    </>
  )
}
