import {
  currentContext,
  errorForReport,
  NO_DATA_COLLECTION,
  reportEnvironment,
  reducedEvent,
  REPORT_FLUSH_MS,
  REPORT_TAG,
  type ErrorReporter,
  type ReportEvent,
  type ReportPart,
  type ReportPlace
} from '@quaerentor/kernel'
import { defaultStackParser, linkedErrorsIntegration, makeNodeTransport, NodeClient, Scope } from '@sentry/node'

export interface SentryReporterSettings {
  /** The address of the project in Sentry's EU region (`isEuSentryDsn`). */
  readonly dsn: string
  /** Which part of the service reports. */
  readonly part: ReportPart
  /** The version of the release, and the environment it runs in. */
  readonly version: string
  readonly environment?: string
  /** The way events leave the process; Sentry's own over HTTPS when none is given. Tests give one that keeps them. */
  readonly transport?: ConstructorParameters<typeof NodeClient>[0]['transport']
}

/**
 * The adapter of `ErrorReporter` on Sentry (record 0010): a client of its own and no global one, with no integration, so nothing else of the process
 * is watched or sent; no tracing, no logs, no profiles, no replays and none of Sentry's AI. The event is rebuilt from an allow-list before it leaves
 * (`reducedEvent`), so the cleaning does not depend on what the SDK collects.
 */
export class SentryErrorReporter implements ErrorReporter {
  private readonly client: NodeClient

  constructor(private readonly settings: SentryReporterSettings) {
    const { dsn, version, environment, transport } = settings
    this.client = new NodeClient({
      dsn,
      release: version,
      environment: environment ?? reportEnvironment(process.env['NODE_ENV']),
      integrations: [linkedErrorsIntegration()],
      // No span is made, so the integration that streams them is not wanted
      traceLifecycle: 'static',
      // No integration is used, so the hooks that Sentry puts into the module loader for them are not wanted either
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

  report(error: unknown, place: ReportPlace): string | null {
    try {
      const scope = new Scope()
      scope.setClient(this.client)
      scope.setTag(REPORT_TAG.Part, this.settings.part)
      scope.setTag(REPORT_TAG.Place, place)
      const { correlationId } = currentContext()
      if (correlationId !== undefined) scope.setTag(REPORT_TAG.CorrelationId, correlationId)
      const kept = errorForReport(error)
      // The client does not name the error in the hint as the global function does; the integration that follows the causes reads it there
      return this.client.captureException(kept, { originalException: kept }, scope)
    } catch {
      // A failure of the report never adds to the failure that is reported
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
