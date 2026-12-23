import { LOCALES } from '@/i18n/locales'
import { AREA_PATH } from '@/lib/session/areas'

/** The steps of the sign-up funnel that are sent to Umami as events (task 14.12), each named once. */
export const ANALYTICS_EVENT = {
  SignUpSubmitted: 'sign-up-submitted',
  EmailConfirmed: 'email-confirmed',
  SignedIn: 'signed-in'
} as const

export type AnalyticsEvent = (typeof ANALYTICS_EVENT)[keyof typeof ANALYTICS_EVENT]

interface UmamiTracker {
  track: (name?: string) => void
}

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
 * admin area, where a person is known, are never.
 */
export function isMeasuredPath(pathname: string): boolean {
  const [, first = '', ...rest] = pathname.split('/')
  const withoutLanguage = LOCALES.some((locale) => locale === first) ? `/${rest.join('/')}` : pathname
  return !Object.values(AREA_PATH).some((area) => withoutLanguage === area || withoutLanguage.startsWith(`${area}/`))
}

/** Sends an event of the funnel; nothing happens without the visitor's consent, before the script has loaded, or while no Umami is set. */
export function trackEvent(name: AnalyticsEvent): void {
  if (measuring) window.umami?.track(name)
}

/** Sends a page view of the page the visitor is on now (the script's own automatic one is off: it would follow the visitor into the cabinet). */
export function trackPageView(): void {
  if (measuring) window.umami?.track()
}
