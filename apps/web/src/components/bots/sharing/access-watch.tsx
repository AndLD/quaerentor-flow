'use client'

import { BOT_STANDING } from '@quaerentor/contracts'
import { type JSX, useEffect, useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'

/** How often a page of a bot that is another user's asks whether the access it was opened with still stands. */
const CHECK_MS = 30_000

const NOT_FOUND = 404

/**
 * Lets a page of a guest notice that the access ended (the owner ended it, handed the bot over or deleted it) or changed while it was open (task 22.4): it asks
 * when the page is looked at again and now and then; an access that ended leads to the list of the bots with the reason, and one that changed reads the page again.
 */
export function AccessWatch({ botId, access }: { botId: string; access: string }): JSX.Element | null {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  useEffect(() => {
    if (access === BOT_STANDING.Owner) return
    let stopped = false
    const check = async (): Promise<void> => {
      try {
        const { data, response } = await api.GET('/bots/{botId}/standing', { params: { path: { botId } } })
        if (stopped) return
        if (response.status === NOT_FOUND) router.push('/app/bots?ended=1')
        else if (data !== undefined && data.access !== access) router.refresh()
      } catch {
        // No answer is no news: the next look asks again
      }
    }
    const look = (): void => {
      if (document.visibilityState === 'visible') void check()
    }
    const timer = setInterval(look, CHECK_MS)
    document.addEventListener('visibilitychange', look)
    window.addEventListener('focus', look)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('focus', look)
    }
  }, [api, botId, access, router])
  return null
}
