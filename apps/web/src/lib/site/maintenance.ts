import { MAINTENANCE_STATUS, type MaintenanceState } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { AREA_PATH } from '@/lib/session/areas'

/** The page every address shows while the website is under maintenance (task 14.6), without its language. */
export const MAINTENANCE_PATH = '/maintenance'

/** The sign-in, with the second factor: an admin signs in during a maintenance to end it. */
const SIGN_IN_PATH = '/sign-in'

/** How long the proxy waits for the API's answer before it lets the page be: a slow API does not shut the website too. */
const ASK_TIMEOUT_MS = 2000

const OFF: MaintenanceState = { status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null }

const under = (path: string, base: string): boolean => path === base || path.startsWith(`${base}/`)

/** Whether a page, by its path without its language, stays open during a maintenance: the admin area, the sign-in and the maintenance page itself. */
export const isOpenDuringMaintenance = (path: string): boolean =>
  [AREA_PATH.Admin, SIGN_IN_PATH, MAINTENANCE_PATH].some((base) => under(path, base))

/**
 * The maintenance mode as everyone sees it, asked of the API at every call and never from an earlier answer, so that a start or an end works at
 * once. An API that does not answer is no maintenance: the pages show their own error, and the admin may always end it.
 */
export async function readMaintenance(): Promise<MaintenanceState> {
  try {
    const api = createApiClient({
      baseUrl: readWebEnvironment().API_URL,
      cache: 'no-store',
      signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
    })
    return (await api.GET('/site/maintenance')).data ?? OFF
  } catch {
    return OFF
  }
}
