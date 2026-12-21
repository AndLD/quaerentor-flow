import { AsyncResource } from 'node:async_hooks'
import type { Logger } from '@quaerentor/kernel'

/** The routes that the server's and the site's checks call all the time: their lines say nothing, so they are kept for `debug`. */
const CHECK_ROUTES: ReadonlySet<string> = new Set(['/api/health', '/api/ready'])

/** What a line says of a request of no route: its address is not written, as anything may be in it. */
const UNMATCHED_ROUTE = 'unmatched'

interface Request {
  readonly method: string
  /** The route that took the request: its pattern, with no id of the address in it. */
  readonly route?: { readonly path: string }
  /** Set by the guard of a signed-in route. */
  readonly user?: { readonly id: string }
}

interface Response {
  readonly statusCode: number
  once(event: 'close', listener: () => void): unknown
}

/**
 * A line for every request once it ends (I-127): the method, the route, the status and the id of the signed-in user, so that who asked for an
 * action can be told. No address, body, header or email is written.
 */
export function requestLog(log: Logger) {
  return (request: Request, response: Response, next: () => void): void => {
    response.once(
      'close',
      // Bound here, in the request's context, so that the line carries its correlation id
      AsyncResource.bind(() => {
        const route = request.route?.path ?? UNMATCHED_ROUTE
        const line = {
          method: request.method,
          route,
          status: response.statusCode,
          userId: request.user?.id ?? null
        }
        if (CHECK_ROUTES.has(route)) log.debug(line, 'request')
        else log.info(line, 'request')
      })
    )
    next()
  }
}
