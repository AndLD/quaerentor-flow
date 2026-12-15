import { SESSION_COOKIE } from '@quaerentor/contracts'

/** The part of an HTTP answer that a handler of the session writes itself. */
export interface CookieResponse {
  setHeader(name: 'set-cookie', value: string): void
}

/** A request as the sign-in reads it. */
export interface CookieRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
}

/** The secret of the request's session, or nothing. */
export function sessionSecretOf({ headers }: CookieRequest): string | undefined {
  const header = headers['cookie']
  if (typeof header !== 'string') return undefined
  return header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1)
}

// No script reads it, and no other site sends it with a write. A browser keeps a secure cookie of http://localhost too (Safari does not)
const ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Lax'

/** The header's value of a session's cookie. */
export const sessionCookieOf = (secret: string, expiresAt: Date): string =>
  `${SESSION_COOKIE}=${secret}; Expires=${expiresAt.toUTCString()}; ${ATTRIBUTES}`

export function setSessionCookie(response: CookieResponse, secret: string, expiresAt: Date): void {
  response.setHeader('set-cookie', sessionCookieOf(secret, expiresAt))
}

export function clearSessionCookie(response: CookieResponse): void {
  response.setHeader('set-cookie', `${SESSION_COOKIE}=; Max-Age=0; ${ATTRIBUTES}`)
}
