'use client'

import { useEffect } from 'react'

/**
 * Takes the page to the section that its address names, once the page is there with its data: a link from another page leads to a section and
 * not to the top (I-241). The sections hold what the server read, so none changes its height after this runs.
 */
export function ScrollToSection(): null {
  useEffect(() => {
    const go = (): void => {
      // Every id of the page is plain ASCII, so a hash that does not decode names none
      const id = window.location.hash.slice(1)
      if (id !== '') document.getElementById(id)?.scrollIntoView()
    }
    go()
    window.addEventListener('hashchange', go)
    return () => {
      window.removeEventListener('hashchange', go)
    }
  }, [])
  return null
}
