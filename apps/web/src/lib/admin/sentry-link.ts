/** A Sentry address of the EU region: the key, the organization's id in the host, and the project's id (the one thing kept). */
const DSN = /^https:\/\/[^@/]+@o\d+\.ingest\.de\.sentry\.io\/(\d+)$/

/**
 * The search of one event in Sentry's EU region, in the project of the service's address (`SENTRY_DSN`), as `id:<event id>`. The project is read from that
 * address, and the page of issues of the region opens the organization of the admin who is signed in to Sentry, so no name of either is in the code; nothing while the address is not set or is not one of the EU region. An incident
 * keeps the id of an event, not of an issue, so it is found by a search of the events (task 18.4).
 */
export function sentryEventUrl(dsn: string | null | undefined, eventId: string | null): string | null {
  if (dsn === null || dsn === undefined || eventId === null) return null
  const match = DSN.exec(dsn)
  if (match === null) return null
  const [, project] = match
  const query = new URLSearchParams({ project: project ?? '', query: `id:${eventId}` })
  return `https://de.sentry.io/issues/?${query.toString()}`
}
