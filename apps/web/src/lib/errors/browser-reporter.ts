import {
  isOfOrigin,
  NO_DATA_COLLECTION,
  REPORT_PART,
  REPORT_PLACE,
  REPORT_TAG,
  reducedEvent,
  reportEnvironment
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
 * tracing, no replay; no cookie or storage is set; the only address reached is the DSN's. An error that has no frame of a script that this site's build
 * serves (`/_next/`: an extension's, another page's, a cross-origin `Script error.` that the SDK gives the page's own address) is not sent, and the event is rebuilt from an allow-list before it leaves. It gives back the way to stop.
 */
export function startBrowserReporting({ dsn, version, transport }: BrowserReportingSettings): () => void {
  if (started) return () => undefined
  started = true
  const { origin } = window.location
  Sentry.init({
    dsn,
    release: version,
    environment: reportEnvironment(process.env.NODE_ENV),
    defaultIntegrations: false,
    integrations: [
      Sentry.linkedErrorsIntegration(),
      Sentry.globalHandlersIntegration({ onerror: true, onunhandledrejection: true }),
      Sentry.dedupeIntegration()
    ],
    traceLifecycle: 'static',
    dataCollection: NO_DATA_COLLECTION,
    maxBreadcrumbs: 0,
    sendClientReports: false,
    attachStacktrace: true,
    ...(transport !== undefined && { transport }),
    beforeSend: (event) => (isOfOrigin(event, `${origin}/_next`) ? reducedEvent(event) : null)
  })
  const scope = Sentry.getCurrentScope()
  scope.setTag(REPORT_TAG.Part, REPORT_PART.WebBrowser)
  scope.setTag(REPORT_TAG.Place, REPORT_PLACE.Page)
  scope.setTag(REPORT_TAG.CorrelationId, crypto.randomUUID())
  return () => {
    started = false
    void Sentry.close()
  }
}

/** Reports an error that a boundary of the page caught; nothing is sent where the reports were not started. */
export function reportFromBrowser(error: unknown): void {
  if (started) Sentry.captureException(error)
}
