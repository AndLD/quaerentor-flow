'use client'

import { useEffect } from 'react'
import { usePathname } from '@/i18n/navigation'
import { LAND_EVENT, landOn } from '@/lib/finder/land'

/**
 * Lands on the anchor of the address (I-246): when a page opens with one, when the address changes on the same page, and when the header's search
 * has led here. It opens the card if it is folded, scrolls to it and marks it for a moment. It draws nothing.
 */
export function AnchorLanding(): null {
  const pathname = usePathname()
  useEffect(() => {
    let stop = (): void => undefined
    const land = (): void => {
      stop()
      const anchor = decodeURIComponent(window.location.hash.slice(1))
      stop = anchor === '' ? () => undefined : landOn(anchor)
    }
    land()
    window.addEventListener('hashchange', land)
    window.addEventListener(LAND_EVENT, land)
    return () => {
      stop()
      window.removeEventListener('hashchange', land)
      window.removeEventListener(LAND_EVENT, land)
    }
  }, [pathname])
  return null
}
