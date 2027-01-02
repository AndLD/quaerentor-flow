import { isEuSentryDsn, NO_ERROR_REPORTER, type ErrorReporter, type ReportPart } from '@quaerentor/kernel'
import { z } from 'zod'
import { SentryErrorReporter } from './sentry-error-reporter.js'

/** What the service's processes read to report their errors (record 0010): both optional, and with no address nothing is reported. */
export const errorReportingEnvironment = {
  /** The address of the project `quaerentor` in Sentry's EU region; empty reports nowhere. */
  SENTRY_DSN: z
    .string()
    .default('')
    .refine((value) => value === '' || isEuSentryDsn(value), {
      error: 'SENTRY_DSN is an address of Sentry’s EU region: https://<key>@<host>.ingest.de.sentry.io/<project id>'
    }),
  /** The version of the release, which the image carries; a process run from the sources has none. */
  APP_VERSION: z.string().default('unknown')
}

export interface ErrorReportingSettings {
  readonly SENTRY_DSN: string
  readonly APP_VERSION: string
}

/** The reporter of a process: Sentry's where the address is set, the one that reports nowhere where it is not. */
export function createErrorReporter(settings: ErrorReportingSettings, part: ReportPart): ErrorReporter {
  return settings.SENTRY_DSN === ''
    ? NO_ERROR_REPORTER
    : new SentryErrorReporter({ dsn: settings.SENTRY_DSN, part, version: settings.APP_VERSION })
}
