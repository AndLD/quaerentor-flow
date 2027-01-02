import {
  errorForReport,
  NO_DATA_COLLECTION,
  reportEnvironment,
  reducedEvent,
  REPORT_FLUSH_MS,
  REPORT_PART,
  REPORT_TAG,
  type ReportEvent,
  type ReportPlace
} from '@quaerentor/kernel/error-reporting'
import { defaultStackParser, linkedErrorsIntegration, makeNodeTransport, NodeClient, Scope } from '@sentry/node'
import { readWebEnvironment } from '@/environment'

export interface ServerReporterSettings {
  readonly dsn: string
  readonly version: string
  /** The way events leave the process; Sentry's own over HTTPS when none is given. Tests give one that keeps them. */
  readonly transport?: ConstructorParameters<typeof NodeClient>[0]['transport']
}

/**
 * The adapter of `ErrorReporter` for the website's server (record 0010): a client of Sentry of its own, with no integration, so that nothing of the
 * requests it serves is watched; an error is reported with its correlation id, and the event is rebuilt from an allow-list before it leaves.
 */
export class WebServerErrorReporter {
  private readonly client: NodeClient

  constructor({ dsn, version, transport }: ServerReporterSettings) {
    this.client = new NodeClient({
      dsn,
      release: version,
      environment: reportEnvironment(process.env['NODE_ENV']),
      integrations: [linkedErrorsIntegration()],
      // No span is made, so the integration that streams them is not wanted
      traceLifecycle: 'static',
      enableRuntimeChannelInjection: false,
      stackParser: defaultStackParser,
      transport: transport ?? makeNodeTransport,
      dataCollection: NO_DATA_COLLECTION,
      maxBreadcrumbs: 0,
      sendClientReports: false,
      attachStacktrace: true,
      beforeSend: (event) => reducedEvent(event as ReportEvent) as typeof event
    })
    this.client.init()
  }

  /** Reports an error of a request of the server, with the correlation id of that request. Never throws. */
  report(error: unknown, place: ReportPlace, correlationId: string): string | null {
    try {
      const scope = new Scope()
      scope.setClient(this.client)
      scope.setTag(REPORT_TAG.Part, REPORT_PART.Web)
      scope.setTag(REPORT_TAG.Place, place)
      scope.setTag(REPORT_TAG.CorrelationId, correlationId)
      const kept = errorForReport(error)
      // The client does not name the error in the hint as the global function does; the integration that follows the causes reads it there
      return this.client.captureException(kept, { originalException: kept }, scope)
    } catch {
      return null
    }
  }

  async flush(timeoutMs = REPORT_FLUSH_MS): Promise<void> {
    try {
      await this.client.flush(timeoutMs)
    } catch {
      // The process ends anyway
    }
  }
}

/** The server's reporter, made at its first error and kept: none where the deployment sets no address. */
let shared: WebServerErrorReporter | null | undefined

export function webServerReporter(): WebServerErrorReporter | null {
  if (shared !== undefined) return shared
  const { SENTRY_DSN: dsn, APP_VERSION: version } = readWebEnvironment()
  shared = dsn === undefined ? null : new WebServerErrorReporter({ dsn, version })
  return shared
}
