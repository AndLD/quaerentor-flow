'use client'

import { type JSX, useEffect } from 'react'
import { startBrowserReporting } from '@/lib/errors/browser-reporter'

/**
 * Starts the reports of the page's errors once the page is shown, where the deployment has set Sentry's address (task 18.7). It shows nothing, and it
 * is no tool of the cookie notice: no cookie is set and nothing of the visitor is sent.
 */
export function ErrorReporting({ dsn, version }: { dsn: string; version: string }): JSX.Element | null {
  useEffect(() => {
    return startBrowserReporting({ dsn, version })
  }, [dsn, version])
  return null
}
