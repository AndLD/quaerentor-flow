import { REPORT_PLACE } from '@quaerentor/kernel/error-reporting'
import { readWebEnvironment } from './environment'

/** Next.js calls it once when the server starts: a wrong value stops the start, not the first request. */
export function register(): void {
  readWebEnvironment()
}

/** What Next.js tells of the request that failed: only its headers are read, for the correlation id. */
interface FailedRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
}

/**
 * Next.js calls it for every error of a render, a route or the proxy on the server (record 0010). The error is reported with a correlation id and
 * nothing of the request: not its path, its headers, its cookies or its body.
 */
export async function onRequestError(error: unknown, request: FailedRequest): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return
  const { webServerReporter } = await import('./lib/errors/server-reporter')
  const { correlationIdOf } = await import('./lib/errors/request-id')
  const reporter = webServerReporter()
  if (reporter === null) return
  reporter.report(error, REPORT_PLACE.Request, correlationIdOf(request.headers))
  await reporter.flush()
}
