import {
  isOfOrigin,
  NO_DATA_COLLECTION,
  REPORT_PART,
  REPORT_PLACE,
  REPORT_TAG,
  reducedEvent
} from '@quaerentor/kernel/error-reporting'
import * as Sentry from '@sentry/browser'

export interface BrowserReportingSettings {
  /** The address of the project in Sentry's EU region: the only address the page reaches for it. */
  readonly dsn: string
  readonly version: string
  /** The way events leave the page; Sentry's own fetch when none is given. Tests give one that keeps them. */
  readonly transport?: Sentry.BrowserOptions['transport']
}

let started = false

/**
 * Starts the reports of errors of this page (record 0010): the errors that nobody caught (`onerror` and the unhandled rejections) and those of the
 * page's error boundary, and nothing else. No integration beyond the first is on, so there are no breadcrumbs, no session, no request context, no
 * tracing, no replay; no cookie or storage is set; the only address reached is the DSN's. An error that has no frame of a script of this site (an
 * extension's, another page's) is not sent, and the event is rebuilt from an allow-list before it leaves.
 */
export function startBrowserReporting({ dsn, version, transport }: BrowserReportingSettings): void {
  if (started) return
  started = true
  const { origin } = window.location
  Sentry.init({
    dsn,
    release: version,
    environment: 'production',
    defaultIntegrations: false,
    integrations: [
      Sentry.globalHandlersIntegration({ onerror: true, onunhandledrejection: true }),
      Sentry.dedupeIntegration()
    ],
    dataCollection: NO_DATA_COLLECTION,
    maxBreadcrumbs: 0,
    sendClientReports: false,
    attachStacktrace: true,
    ...(transport !== undefined && { transport }),
    beforeSend: (event) => (isOfOrigin(event, origin) ? reducedEvent(event) : null)
  })
  const scope = Sentry.getCurrentScope()
  scope.setTag(REPORT_TAG.Part, REPORT_PART.WebBrowser)
  scope.setTag(REPORT_TAG.Place, REPORT_PLACE.Page)
  scope.setTag(REPORT_TAG.CorrelationId, crypto.randomUUID())
}

/** Reports an error that a boundary of the page caught; nothing is sent where the reports were not started. */
export function reportFromBrowser(error: unknown): void {
  if (started) Sentry.captureException(error)
}

/** For the tests: the page starts again. */
export function stopBrowserReportingForTests(): void {
  started = false
  void Sentry.close()
}
