/** How long a session lives without a new sign-in: as long as the refresh token of the user pool's client (deploy/terraform/identity). */
export const SESSION_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** A session's last use is written at most this often, so that a page of many requests writes it once. */
const LAST_USED_STEP_MS = 5 * 60 * 1000

/** The longest name of a device that is kept: it is what the browser says of itself. */
const LONGEST_DEVICE = 300

export const sessionEnd = (start: Date): Date => new Date(start.getTime() + SESSION_DAYS * DAY_MS)

export const isLastUseStale = (lastUsedAt: Date, now: Date): boolean =>
  now.getTime() - lastUsedAt.getTime() >= LAST_USED_STEP_MS

export const deviceName = (userAgent: string | undefined): string => (userAgent ?? '').slice(0, LONGEST_DEVICE)
