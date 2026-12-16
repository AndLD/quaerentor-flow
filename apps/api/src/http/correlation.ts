import { randomUUID } from 'node:crypto'
import { runInContext } from '@quaerentor/kernel'

export const REQUEST_ID_HEADER = 'x-request-id'

/** What an edge or a caller may send as the id of a request; anything else is replaced. */
const ACCEPTED = /^[A-Za-z0-9-]{1,64}$/

interface Request {
  readonly headers: Record<string, string | string[] | undefined>
}

interface Response {
  setHeader(name: string, value: string): void
}

/** Every request runs with a correlation id, which its log lines and the jobs it sends carry, and which its answer names. */
export function correlate(request: Request, response: Response, next: () => void): void {
  const sent = request.headers[REQUEST_ID_HEADER]
  const correlationId = typeof sent === 'string' && ACCEPTED.test(sent) ? sent : randomUUID()
  response.setHeader(REQUEST_ID_HEADER, correlationId)
  runInContext({ correlationId }, next)
}
