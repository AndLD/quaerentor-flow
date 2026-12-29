'use client'

import { usePathname } from 'next/navigation'
import Script from 'next/script'
import { createContext, type JSX, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { type Consent, consentCookie, readStoredConsent } from '@/lib/analytics/consent'
import { isInvitePath } from '@/lib/readers/invite-path'
import { isMeasuredPath, setMeasuring, trackPageView, UMAMI_SCRIPT_ID } from '@/lib/analytics/events'
import type { UmamiSettings } from '@/lib/analytics/umami'
import { CookieNotice } from './cookie-notice'

interface ConsentState {
  /** Whether a tool beyond the essential cookies is set: with none, there is no notice and nothing to choose. */
  readonly available: boolean
  /** Opens the notice again, so that the visitor can change their choice. */
  readonly reopen: () => void
}

const ConsentContext = createContext<ConsentState>({ available: false, reopen: () => undefined })

/** The notice's state for the parts of the page that lead back to it. */
export function useConsent(): ConsentState {
  return useContext(ConsentContext)
}

/**
 * The cookie notice and what it allows (task 14.12, Q22 and Q26): with Umami set, it asks the visitor once, keeps the choice, and loads
 * Umami's script on the public pages only after the visitor allowed analytics. Without Umami it renders nothing but the page.
 */
export function ConsentProvider({
  initial,
  umami,
  children
}: {
  /** The choice the visitor made before, read from the request's cookie, or null when they have not chosen. */
  initial: Consent | null
  umami: UmamiSettings | null
  children: ReactNode
}): JSX.Element {
  const pathname = usePathname()
  const [consent, setConsent] = useState(initial)
  const [open, setOpen] = useState(initial === null)
  const [reopened, setReopened] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const available = umami !== null
  const measuring = available && consent?.analytics === true && loaded && isMeasuredPath(pathname)

  const choose = useCallback((choice: Consent): void => {
    document.cookie = consentCookie(choice, window.location.protocol === 'https:')
    setConsent(choice)
    setOpen(false)
    setReopened(false)
  }, [])
  const reopen = useCallback((): void => {
    setReopened(true)
    setOpen(true)
  }, [])

  // The cookie may have changed since the server made this page (another tab, a page kept by the browser's history): it decides. The browser's
  // cookies are outside React, and they are read once, when the page is shown
  useEffect(() => {
    const stored = readStoredConsent(document.cookie)
    if ((stored?.analytics ?? null) === (initial?.analytics ?? null)) return
    /* eslint-disable react-hooks/set-state-in-effect -- the cookie is an external system, read once after the first render */
    setConsent(stored)
    setOpen(stored === null)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initial])

  useEffect(() => {
    setMeasuring(measuring)
    if (measuring) trackPageView()
    return () => {
      setMeasuring(false)
    }
  }, [measuring, pathname])

  const state = useMemo(() => ({ available, reopen }), [available, reopen])
  return (
    <ConsentContext.Provider value={state}>
      {children}
      {available && open && !isInvitePath(pathname) && (
        <CookieNotice consent={consent} focus={reopened} onChoose={choose} />
      )}
      {umami !== null && consent?.analytics === true && isMeasuredPath(pathname) && (
        <Script
          id={UMAMI_SCRIPT_ID}
          src={umami.scriptUrl}
          strategy="afterInteractive"
          data-website-id={umami.websiteId}
          // Page views are sent by the provider: the script's own would follow a visitor into the cabinet
          data-auto-track="false"
          data-exclude-search="true"
          onReady={() => {
            setLoaded(true)
          }}
        />
      )}
    </ConsentContext.Provider>
  )
}
