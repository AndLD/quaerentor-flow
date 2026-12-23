/** The categories of cookies and of the tools like them that the cookie notice names: the essential ones are always on, the others need a choice. */
export const COOKIE_CATEGORY = { Essential: 'essential', Analytics: 'analytics' } as const

/**
 * The version of the notice's categories. A new category (a tool that sets cookies, added after consent) raises it, and everyone who chose
 * before it is asked again.
 */
export const CONSENT_VERSION = 1

/** The visitor's choice, kept in a cookie of the notice's own: it is an essential one, set only when they choose. */
export const CONSENT_COOKIE = 'consent'

/** Six months: a choice is asked again after that. */
const CONSENT_SECONDS = 60 * 60 * 24 * 183

/** What a visitor allowed beyond the essential cookies. */
export interface Consent {
  readonly analytics: boolean
}

/** The value of the cookie, or null when it is missing, is not ours or is of another version of the notice. */
export function parseConsent(raw: string | undefined): Consent | null {
  if (raw === undefined) return null
  try {
    const value: unknown = JSON.parse(decodeURIComponent(raw))
    if (typeof value !== 'object' || value === null) return null
    const { v, analytics } = value as { v?: unknown; analytics?: unknown }
    return v === CONSENT_VERSION && typeof analytics === 'boolean' ? { analytics } : null
  } catch {
    return null
  }
}

/** The choice kept in the browser now, read from its cookies: another tab may have changed it since this page was made. */
export function readStoredConsent(cookies: string): Consent | null {
  const found = cookies
    .split('; ')
    .find((part) => part.startsWith(`${CONSENT_COOKIE}=`))
    ?.slice(CONSENT_COOKIE.length + 1)
  return parseConsent(found)
}

/** The whole cookie that keeps a choice, as `document.cookie` takes it: for the whole site, for the browser's session no longer than six months. */
export function consentCookie(consent: Consent, secure: boolean): string {
  const value = encodeURIComponent(JSON.stringify({ v: CONSENT_VERSION, analytics: consent.analytics }))
  return `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${String(CONSENT_SECONDS)}; SameSite=Lax${secure ? '; Secure' : ''}`
}
