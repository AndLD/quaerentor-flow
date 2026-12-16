/**
 * How long a session lives without a new sign-in. The refresh token of the user pool's client lives longer, 62 days (deploy/terraform/identity),
 * so that the token a deletion keeps from a session of this age still opens when its 30 days of window have passed (task 12.18).
 */
export const SESSION_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** A session's last use is written at most this often, so that a page of many requests writes it once. */
const LAST_USED_STEP_MS = 5 * 60 * 1000

/** The longest name of a device that is kept: it is what the browser says of itself. */
const LONGEST_DEVICE = 300

/** How old a new sign-in with Google may be for what the session alone must not do (I-46): the time to choose a password, and no more. */
const CONFIRMATION_MS = 5 * 60 * 1000

/** Whether a sign-in made at this time still confirms who is at the session. */
export const isFreshSignIn = (signedInAt: Date, now: Date): boolean =>
  now.getTime() - signedInAt.getTime() <= CONFIRMATION_MS

export const sessionEnd = (start: Date): Date => new Date(start.getTime() + SESSION_DAYS * DAY_MS)

export const isLastUseStale = (lastUsedAt: Date, now: Date): boolean =>
  now.getTime() - lastUsedAt.getTime() >= LAST_USED_STEP_MS

export const deviceName = (userAgent: string | undefined): string => (userAgent ?? '').slice(0, LONGEST_DEVICE)
