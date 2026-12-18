'use client'

import { useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'

type Destination = Parameters<ReturnType<typeof useRouter>['replace']>[0]

/** Ends the session in the API and opens `destination`; a session that could not be ended stays, and `failed` says so. */
export function useSignOut(destination: Destination): {
  signOut: () => Promise<void>
  leaving: boolean
  failed: boolean
} {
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
    router.replace(destination)
    router.refresh()
  }

  return { signOut, leaving, failed }
}
