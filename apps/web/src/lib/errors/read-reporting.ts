import { connection } from 'next/server'
import { readWebEnvironment } from '@/environment'

/** What the pages need to report their errors. */
export interface ReportingSettings {
  readonly dsn: string
  readonly version: string
}

/**
 * Sentry's address and the version, or null while the address is not set: no page then reports anything. Read at every request, never at the build,
 * so that setting it needs a deployment of the setting alone and no new build of the image (the same way as Umami's).
 */
export async function readReporting(): Promise<ReportingSettings | null> {
  await connection()
  const { SENTRY_DSN: dsn, APP_VERSION: version } = readWebEnvironment()
  return dsn === undefined ? null : { dsn, version }
}
