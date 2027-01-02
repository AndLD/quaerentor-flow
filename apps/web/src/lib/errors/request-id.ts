/** What an edge or a caller may send as the id of a request (the API's own rule, `correlate`); anything else is replaced. */
const ACCEPTED = /^[A-Za-z0-9-]{1,64}$/

/** The correlation id of a request of the server: the one it came with when it is well formed, else a new one. */
export function correlationIdOf(headers: Readonly<Record<string, string | string[] | undefined>>): string {
  const sent = headers['x-request-id']
  return typeof sent === 'string' && ACCEPTED.test(sent) ? sent : crypto.randomUUID()
}
