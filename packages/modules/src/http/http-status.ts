/** The HTTP statuses an adapter decides on. */
export const HttpStatus = {
  Unauthorized: 401,
  Forbidden: 403,
  RequestTimeout: 408,
  TooManyRequests: 429,
  InternalServerError: 500,
  BadGateway: 502,
  ServiceUnavailable: 503,
  GatewayTimeout: 504,
  UnavailableForLegalReasons: 451
} as const
export type HttpStatus = (typeof HttpStatus)[keyof typeof HttpStatus]

/** The answers that say the service cannot answer now but may on a later try: a timeout, a rate limit, an error or an overload of the server. */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set<HttpStatus>([
  HttpStatus.RequestTimeout,
  HttpStatus.TooManyRequests,
  HttpStatus.InternalServerError,
  HttpStatus.BadGateway,
  HttpStatus.ServiceUnavailable,
  HttpStatus.GatewayTimeout
])

/** Whether an answer with this status is worth trying again after a wait. */
export function isTransientStatus(status: number): boolean {
  return TRANSIENT_STATUSES.has(status)
}
