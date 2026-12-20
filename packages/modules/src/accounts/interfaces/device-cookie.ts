import { createHash } from 'node:crypto'
import type { SignInDevices } from '../application/sign-in-devices.js'
import type { User } from '../domain/user.js'
import { cookieOf, type CookieRequest } from './session-cookie.js'

/** As long as a browser keeps a cookie: 400 days. */
const DEVICE_SECONDS = 400 * 86_400

// Only the sign-in's own paths get it
const ATTRIBUTES = 'Path=/api/session; HttpOnly; Secure; SameSite=Lax'

/** The cookie of a user on this device: one a user, so that several people of one browser each keep their own. */
export const deviceCookieName = (userId: string): string =>
  `device_${createHash('sha256').update(userId).digest('hex').slice(0, 16)}`

/** The device's cookie to send beside the session's, after a sign-in; the user is told of a device that had none. */
export async function deviceCookieOf(
  devices: Pick<SignInDevices, 'seen'>,
  request: CookieRequest,
  user: Pick<User, 'id' | 'createdAt'>
): Promise<string> {
  const name = deviceCookieName(user.id)
  const mark = await devices.seen(user, cookieOf(request, name))
  return `${name}=${mark}; Max-Age=${String(DEVICE_SECONDS)}; ${ATTRIBUTES}`
}
