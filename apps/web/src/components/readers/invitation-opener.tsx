'use client'

import { type JSX, useEffect } from 'react'

/** What the tab remembers of a link that it opened Telegram for: the tab's own, gone with it, never sent anywhere. */
export const OPENED_KEY = 'reader-invitation-opened'

const goTo = (url: string): void => {
  window.location.assign(url)
}

/**
 * Opens Telegram by itself, once for a visit (task 27.5): the tab keeps that it did, so that coming back to the page, by the browser's way back or by
 * a reload, opens nothing again. The address is the plain one of Telegram, which opens the app where there is one and says what to do where there is
 * none; an address of the app itself would end in an error. A browser may refuse, ask first or have nothing to open, and tells the page nothing:
 * the button is on the page from the start, and this renders nothing.
 */
export function InvitationOpener({
  telegramUrl,
  go = goTo
}: {
  telegramUrl: string
  /** How the tab leaves for the address: the browser's own way, which a test replaces, since a page of a test cannot leave. */
  go?: (url: string) => void
}): JSX.Element | null {
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(OPENED_KEY) === telegramUrl) return
      window.sessionStorage.setItem(OPENED_KEY, telegramUrl)
    } catch {
      // A browser that keeps nothing for the tab (private mode of some) is left with the button: opening again at every visit would be worse than not at all
      return
    }
    go(telegramUrl)
  }, [telegramUrl, go])
  return null
}
