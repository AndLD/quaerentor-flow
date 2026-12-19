import type { Caller } from '../application/account-settings.js'
import type { User } from '../domain/user.js'
import { type CookieRequest, sessionSecretOf } from './session-cookie.js'

/** The signed-in user of a request with the secret of its session, as the use cases of their own account take them. */
export const callerOf = (user: User, request: CookieRequest): Caller => ({ user, secret: sessionSecretOf(request) })
