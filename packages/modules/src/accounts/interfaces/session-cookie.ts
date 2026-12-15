import { SESSION_COOKIE } from '@quaerentor/contracts'

/** The cookie of a sign-in that waits for the code of the authenticator app; only the sign-in's own paths get it. */
export const PENDING_SIGN_IN_COOKIE = 'pending_sign_in'

/** As long as the user pool waits for the code: its client's `auth_session_validity`, three minutes (deploy/terraform/identity). */
const PENDING_SECONDS = 180

/** The part of an HTTP answer that a handler of the session writes itself. */
export interface CookieResponse {
  setHeader(name: 'set-cookie', value: string | string[]): void
}

/** A request as the sign-in reads it. */
export interface CookieRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
}

/** The value of a cookie of the request, or nothing. */
export function cookieOf({ headers }: CookieRequest, name: string): string | undefined {
  const header = headers['cookie']
  if (typeof header !== 'string') return undefined
  return header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

/** The secret of the request's session, or nothing. */
export const sessionSecretOf = (request: CookieRequest): string | undefined => cookieOf(request, SESSION_COOKIE)

// No script reads it, and no other site sends it with a write. A browser keeps a secure cookie of http://localhost too (Safari does not)
const ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Lax'

/** The header's value of a session's cookie. */
export const sessionCookieOf = (secret: string, expiresAt: Date): string =>
  `${SESSION_COOKIE}=${secret}; Expires=${expiresAt.toUTCString()}; ${ATTRIBUTES}`

const PENDING_ATTRIBUTES = 'Path=/api/session; HttpOnly; Secure; SameSite=Lax'

export const pendingSignInCookieOf = (sealed: string): string =>
  `${PENDING_SIGN_IN_COOKIE}=${sealed}; Max-Age=${String(PENDING_SECONDS)}; ${PENDING_ATTRIBUTES}`

export const ENDED_PENDING_SIGN_IN_COOKIE = `${PENDING_SIGN_IN_COOKIE}=; Max-Age=0; ${PENDING_ATTRIBUTES}`

export function setSessionCookie(response: CookieResponse, secret: string, expiresAt: Date): void {
  response.setHeader('set-cookie', sessionCookieOf(secret, expiresAt))
}

export function clearSessionCookie(response: CookieResponse): void {
  response.setHeader('set-cookie', `${SESSION_COOKIE}=; Max-Age=0; ${ATTRIBUTES}`)
}
