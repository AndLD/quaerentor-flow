import { readStoredConsent } from '@/lib/analytics/consent'
import { LOCALES } from '@/i18n/locales'
import { isInvitePath } from '@/lib/readers/invite-path'
import { AREA_PATH } from '@/lib/session/areas'

/** The steps of the sign-up funnel that are sent to Umami as events (task 14.12), each named once. */
export const ANALYTICS_EVENT = {
  SignUpSubmitted: 'sign-up-submitted',
  EmailConfirmed: 'email-confirmed',
  SignedIn: 'signed-in'
} as const

export type AnalyticsEvent = (typeof ANALYTICS_EVENT)[keyof typeof ANALYTICS_EVENT]

/** What Umami's script sends about a page view or an event: its own, with the fields a caller replaces. */
interface UmamiPayload {
  readonly url: string
  readonly referrer: string
  readonly name?: string
}

interface UmamiTracker {
  track: (payload: (own: UmamiPayload) => UmamiPayload) => void
}

/**
 * The id of Umami's script element. It must name no property that the script sets on `window`: a browser gives an element with an id a property
 * of that name on `window`, and Umami's script sets its tracker only while `window.umami` is empty, so `id="umami"` kept it from ever being set
 * (I-181).
 */
export const UMAMI_SCRIPT_ID = 'umami-script'

declare global {
  interface Window {
    umami?: UmamiTracker
  }
}

/** Whether the visitor allows measuring right now: the consent's state, written by the notice. Withdrawn, nothing is sent although the script stays loaded. */
let measuring = false

export function setMeasuring(on: boolean): void {
  measuring = on
}

/**
 * Whether a page is measured: the public pages are (the site, the legal pages and the account pages of the sign-up), and the cabinet and the
 * admin area, where a person is known, are never, and nor is the page of an invitation, whose address is a secret (task 27.5).
 */
export function isMeasuredPath(pathname: string): boolean {
  if (isInvitePath(pathname)) return false
  const [, first = '', ...rest] = pathname.split('/')
  const withoutLanguage = LOCALES.some((locale) => locale === first) ? `/${rest.join('/')}` : pathname
  return !Object.values(AREA_PATH).some((area) => withoutLanguage === area || withoutLanguage.startsWith(`${area}/`))
}

/**
 * Whether anything may be sent now: the notice's state says so, and so does the cookie of the browser, read again at every send, so that a
 * choice taken back in another tab stops this one too.
 */
function allowed(): boolean {
  return measuring && readStoredConsent(document.cookie)?.analytics === true
}

/** The tracker, or null when the script has not set one, or when `window.umami` is something else (an element of the page, say). */
function readTracker(): UmamiTracker | null {
  const found: unknown = window.umami
  if (typeof found !== 'object' || found === null || !('track' in found) || typeof found.track !== 'function')
    return null
  return found as UmamiTracker
}

/**
 * The script's own page view is off, and without it the script keeps the address of the page it was loaded on: every send names the address of
 * the page the visitor is on now (without its query, which the visitor's own data may be in). Measuring never breaks a page: no tracker, or a
 * tracker that throws, is no event.
 */
function send(name: string | undefined): void {
  const tracker = readTracker()
  if (tracker === null) return
  try {
    tracker.track((own) => ({ ...own, url: window.location.pathname, ...(name === undefined ? {} : { name }) }))
  } catch {
    // A failed measure is lost, and the page goes on
  }
}

/** Sends an event of the funnel; nothing happens without the visitor's consent, before the script has loaded, or while no Umami is set. */
export function trackEvent(name: AnalyticsEvent): void {
  if (allowed()) send(name)
}

/** Sends a page view of the page the visitor is on now (the script's own automatic one is off: it would follow the visitor into the cabinet). */
export function trackPageView(): void {
  if (allowed()) send(undefined)
}
