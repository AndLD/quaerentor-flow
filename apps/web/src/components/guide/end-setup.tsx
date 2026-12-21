'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'

/** Ends the first setup of a user whose bot has run already (task 21.5), so that the tour of the cabinet shows and they are not asked again. */
export function EndSetup(): null {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  useEffect(() => {
    void api
      .PATCH('/account', { body: { onboardingDone: true } })
      .then(({ data }) => {
        if (data) router.refresh()
      })
      .catch(() => undefined)
  }, [api, router])
  return null
}
