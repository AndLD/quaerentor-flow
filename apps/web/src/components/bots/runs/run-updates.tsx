'use client'

import { useEffect } from 'react'
import { useRouter } from '@/i18n/navigation'

/** How often the page of an unfinished run asks again; the runner moves the run meanwhile. */
const REFRESH_EVERY_MS = 2000

/** Reads the page again while its run is not finished. */
export function RunUpdates(): null {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => {
      router.refresh()
    }, REFRESH_EVERY_MS)
    return () => {
      clearInterval(timer)
    }
  }, [router])
  return null
}
